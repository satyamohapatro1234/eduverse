import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { ProgressBar } from '../../components/ui/ProgressBar'
import { useStudentStore } from '../../store/studentStore'
import { Database } from 'lucide-react'
import { OnboardingTitlebar } from '../../components/layout/OnboardingTitlebar'

type Phase = 'starting' | 'downloading' | 'indexing' | 'ready' | 'error' | 'unreachable'

export function VaultSync() {
  const navigate    = useNavigate()
  const setProfile  = useStudentStore((s) => s.setProfile)
  const subjects    = useStudentStore((s) => s.subjects)
  const classNum    = useStudentStore((s) => s.classNum)

  const [phase,         setPhase]         = useState<Phase>('starting')
  const [dlProgress,    setDlProgress]    = useState(0)
  const [indexedChunks, setIndexedChunks] = useState(0)
  const [statusLabel,   setStatusLabel]   = useState('Initialising vault…')
  const [errorMsg,      setErrorMsg]      = useState<string | null>(null)
  const [canContinue,   setCanContinue]   = useState(false)

  const pollRef         = useRef<ReturnType<typeof setInterval> | null>(null)
  const indexPollRef    = useRef<ReturnType<typeof setInterval> | null>(null)
  const indexDoneRef    = useRef(false)

  // ── Phase 1: Poll download progress ────────────────────────────────────────
  const startDownloadPolling = () => {
    pollRef.current = setInterval(async () => {
      try {
        const stats = await window.eduvex.vaultStats(classNum)
        if (stats.error) return
        const dl = stats.download
        if (!dl) return

        // If most chapters failed quickly, server may be unreachable
        const failed = (dl as Record<string, unknown>).failed as number | undefined
        if (failed && dl.done === 0 && failed >= Math.min(dl.total, 4)) {
          clearInterval(pollRef.current!)
          setPhase('unreachable')
          setStatusLabel('NCERT server is temporarily unavailable')
          setErrorMsg('ncert.nic.in is not responding. Vex will download content automatically when the server is reachable again.')
          setCanContinue(true)
          return
        }

        setDlProgress(dl.percent)
        setStatusLabel(`Downloading… ${dl.done} / ${dl.total} chapters`)

        if (dl.percent >= 100) {
          clearInterval(pollRef.current!)
          setStatusLabel('Download complete — building AI index…')
          startIndexingPhase()
        }
      } catch {
        // backend may not be ready yet — keep polling
      }
    }, 2000)
  }

  // ── Phase 2: Ingest PDFs into ChromaDB ─────────────────────────────────────
  const startIndexingPhase = async () => {
    setPhase('indexing')
    setStatusLabel('Indexing content into AI memory…')

    // Fire ingest — runs in background, may take 30–60 min for full corpus
    window.eduvex.vaultIngest().then(() => {
      if (!indexDoneRef.current) {
        indexDoneRef.current = true
        clearInterval(indexPollRef.current!)
        setPhase('ready')
        setStatusLabel('Vault ready!')
        setCanContinue(true)
      }
    }).catch(() => {
      // Ingest timed out or errored — still allow progress, background will retry
      if (!indexDoneRef.current) {
        indexDoneRef.current = true
        clearInterval(indexPollRef.current!)
        setPhase('ready')
        setStatusLabel('Vault syncing in background — you can start now!')
        setCanContinue(true)
      }
    })

    // Poll index stats every 3 s to show growing chunk count
    indexPollRef.current = setInterval(async () => {
      try {
        const stats = await window.eduvex.vaultStats(classNum)
        const indexList = stats?.index as { collection: string; chunks: number }[] | undefined
        if (Array.isArray(indexList)) {
          const total = indexList.reduce((sum, c) => sum + (c.chunks ?? 0), 0)
          setIndexedChunks(total)
        }
      } catch {
        // ignore
      }
    }, 3000)

    // Safety: allow Continue after 15 s regardless — indexing runs in background
    setTimeout(() => {
      if (!indexDoneRef.current) {
        setCanContinue(true)
        setStatusLabel('Indexing continues in background — you can start now!')
      }
    }, 15_000)
  }

  useEffect(() => {
    let cancelled = false

    const init = async () => {
      try {
        // 1. Kick off vault download for the student's class
        const result = await window.eduvex.vaultDownload({ classFilter: [classNum] })
        if (cancelled) return

        if (!result?.ok) {
          // Backend not ready — proceed, vault syncs later
          setPhase('ready')
          setStatusLabel('Vault will sync in background.')
          setCanContinue(true)
          return
        }

        // Check initial stats — if everything is already cached, go straight to indexing
        try {
          const stats = await window.eduvex.vaultStats(classNum)
          const dl = stats?.download
          if (dl && dl.total > 0 && dl.percent >= 100) {
            setDlProgress(100)
            setStatusLabel('PDFs already downloaded — building AI index…')
            startIndexingPhase()
            return
          }
        } catch {
          // stats fetch failed — proceed to normal download flow
        }

        setPhase('downloading')
        setStatusLabel('Download started…')
        startDownloadPolling()
      } catch (err: unknown) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : String(err)
          setErrorMsg(`Backend unreachable: ${msg}`)
          setPhase('ready')
          setStatusLabel('Vault will sync once tutor starts.')
          setCanContinue(true)
        }
      }
    }

    // Safety timeout — if still stuck after 45 s, always show Continue
    const safetyTimer = setTimeout(() => {
      if (!cancelled) {
        setCanContinue(true)
        setPhase((prev) => (prev === 'starting' || prev === 'downloading' ? 'ready' : prev))
        setStatusLabel((prev) =>
          prev.includes('Vault') ? prev : 'Download running in background — you can start now!'
        )
      }
    }, 45_000)

    init()
    return () => {
      cancelled = true
      clearTimeout(safetyTimer)
      if (pollRef.current)      clearInterval(pollRef.current)
      if (indexPollRef.current) clearInterval(indexPollRef.current)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleFinish = () => {
    setProfile({ onboardingDone: true })
    navigate('/dashboard')
  }

  // Indexing progress label
  const indexLabel = phase === 'indexing'
    ? indexedChunks > 0
      ? `Indexed ${indexedChunks.toLocaleString()} chunks so far…`
      : 'Processing PDF content…'
    : statusLabel

  return (
    <motion.div
      initial={{ opacity: 0, x: 40 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.4 }}
      style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 48 }}
    >
      <OnboardingTitlebar />
      <div style={{ width: '100%', maxWidth: 480, textAlign: 'center' }}>
        <p style={{ fontSize: 12, color: '#606080', marginBottom: 16, letterSpacing: '0.04em' }}>Step 5 of 5</p>
        <motion.div
          animate={{ rotate: (phase === 'downloading' || phase === 'indexing') ? 360 : 0 }}
          transition={{ duration: 2, repeat: (phase === 'downloading' || phase === 'indexing') ? Infinity : 0, ease: 'linear' }}
          style={{
            width: 64,
            height: 64,
            borderRadius: 16,
            background: 'rgba(108,99,255,0.1)',
            border: '1px solid #6C63FF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 24px',
          }}
        >
          <Database size={28} color="#6C63FF" />
        </motion.div>

        <h2 style={{ fontSize: 22, fontWeight: 700, color: '#F0F0FF', marginBottom: 8 }}>
          {phase === 'ready'       ? '✅ Vault ready!'
            : phase === 'indexing'  ? '🧠 Building AI index…'
            : phase === 'unreachable' ? '⚠️ NCERT server unavailable'
            : 'Setting up your vault…'}
        </h2>

        <p style={{ fontSize: 14, color: '#8080A8', marginBottom: 24 }}>
          {phase === 'ready'
            ? 'NCERT content is ready. You can start learning right away!'
            : phase === 'indexing'
              ? 'Extracting and embedding textbook content into the knowledge base.'
              : phase === 'unreachable'
                ? "Don't worry — Vex can still teach. Downloads resume automatically."
                : `Downloading Class ${classNum} NCERT content for ${subjects.slice(0, 2).join(', ')}…`}
        </p>

        {errorMsg && (
          <p style={{ fontSize: 12, color: '#FF6B6B', marginBottom: 12 }}>{errorMsg}</p>
        )}

        {/* Phase 1 — Download */}
        <div style={{ marginBottom: phase === 'indexing' || phase === 'ready' ? 16 : 32 }}>
          <ProgressBar
            value={dlProgress}
            height={8}
            showPercent={phase === 'downloading'}
            label={phase === 'downloading' ? statusLabel : phase === 'ready' ? 'Download complete' : 'PDFs downloaded'}
            color={dlProgress >= 100 ? '#22D3A0' : '#6C63FF'}
          />
        </div>

        {/* Phase 2 — Index (shown once download starts completing) */}
        {(phase === 'indexing' || phase === 'ready') && (
          <div style={{ marginBottom: 32 }}>
            <ProgressBar
              value={phase === 'ready' ? 100 : indexedChunks > 0 ? Math.min(90, (indexedChunks / 500) * 100) : 10}
              height={8}
              showPercent={false}
              label={phase === 'ready' ? statusLabel : indexLabel}
              color={phase === 'ready' ? '#22D3A0' : '#00D9FF'}
            />
            <p style={{ fontSize: 12, color: '#404060', marginTop: 8 }}>
              {phase === 'indexing'
                ? 'This runs in the background — you can start learning without waiting.'
                : 'Full NCERT corpus indexed and ready for AI-powered lessons.'}
            </p>
          </div>
        )}

        {phase === 'downloading' && (
          <p style={{ fontSize: 12, color: '#404060', marginBottom: 32 }}>
            Full NCERT download (~600 MB – 3 GB per class) continues in background.
          </p>
        )}

        {canContinue && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
            <Button
              variant="primary"
              size="lg"
              onClick={handleFinish}
              style={{ width: '100%', justifyContent: 'center' }}
            >
              Meet Vex, your tutor →
            </Button>
          </motion.div>
        )}
      </div>
    </motion.div>
  )
}
