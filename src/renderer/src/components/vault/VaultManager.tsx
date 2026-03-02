/**
 * VaultManager.tsx — P7-01
 * Displays vault download progress and allows the user to start a bulk download
 * of all NCERT PDFs (Classes 7–12) from ncert.nic.in, then trigger ChromaDB
 * ingestion (P7-02).
 */
import { useState, useEffect, useRef } from 'react'
import { Card } from '../ui/Card'
import { Button } from '../ui/Button'
import { totalChapterCount, NCERT_MANIFEST } from '../../../../shared/ncert-manifest'

interface VaultStats {
  download?: { total: number; done: number; failed: number; percent: number }
  index?: { collection: string; chunks: number }[]
}

const CLASS_FILTER_OPTIONS = NCERT_MANIFEST.map((c) => c.classNum).sort((a, b) => a - b)

export function VaultManager() {
  const [stats, setStats]           = useState<VaultStats | null>(null)
  const [downloading, setDownloading] = useState(false)
  const [ingesting, setIngesting]   = useState(false)
  const [vaultPath, setVaultPath]   = useState<string | null>(null)
  const [selectedClasses, setSelectedClasses] = useState<number[]>([])
  const [statusMsg, setStatusMsg]   = useState<string | null>(null)
  const pollRef                     = useRef<ReturnType<typeof setInterval> | null>(null)

  // ── Poll stats on mount + when downloading ──────────────────────────────────
  useEffect(() => {
    fetchStats()
    fetchVaultPath()
  }, [])

  useEffect(() => {
    if (downloading) {
      pollRef.current = setInterval(fetchStats, 1500)
    } else {
      if (pollRef.current) clearInterval(pollRef.current)
    }
    return () => { if (pollRef.current) clearInterval(pollRef.current) }
  }, [downloading])

  // ── Live progress via IPC push ───────────────────────────────────────────────
  useEffect(() => {
    if (!window.eduvex?.onVaultProgress) return
    const unsub = window.eduvex.onVaultProgress((p) => {
      setStats((s) => ({
        ...s,
        download: { total: p.total, done: p.done, failed: 0, percent: p.percent },
      }))
      if (p.percent >= 100) {
        setDownloading(false)
        setStatusMsg('Download complete! You can now build the index.')
      }
    })
    return () => unsub?.()
  }, [])

  async function fetchStats() {
    try {
      const res = await window.eduvex.vaultStats()
      if (res && !res.error) setStats(res as VaultStats)
    } catch { /* ignore */ }
  }

  async function fetchVaultPath() {
    try {
      const res = await window.eduvex.vaultPath()
      if (res?.vault) setVaultPath(res.vault)
    } catch { /* ignore */ }
  }

  async function startDownload() {
    setDownloading(true)
    setStatusMsg(null)
    try {
      const cf = selectedClasses.length > 0 ? selectedClasses : undefined
      const res = await window.eduvex.vaultDownload({ classFilter: cf })
      if (res?.error) {
        setStatusMsg(`Error: ${res.error}`)
        setDownloading(false)
      }
    } catch (e) {
      setStatusMsg(`Error: ${String(e)}`)
      setDownloading(false)
    }
  }

  async function startIngest() {
    setIngesting(true)
    setStatusMsg('Building ChromaDB index… this may take 30–90 minutes for a full corpus.')
    try {
      const res = await window.eduvex.vaultIngest()
      if (res?.ok) {
        setStatusMsg('Index built successfully!')
        fetchStats()
      } else {
        setStatusMsg(`Ingest error: ${res?.error ?? 'unknown'}`)
      }
    } catch (e) {
      setStatusMsg(`Ingest error: ${String(e)}`)
    } finally {
      setIngesting(false)
    }
  }

  function toggleClass(c: number) {
    setSelectedClasses((prev) =>
      prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]
    )
  }

  const dl = stats?.download
  const ix = stats?.index
  const progressPct = dl ? dl.percent : 0

  return (
    <Card padding={20} style={{ marginBottom: 16 }}>
      <h3 style={{ fontSize: 14, fontWeight: 600, color: '#A0A0C0', marginBottom: 4 }}>
        Vault Manager
      </h3>
      <p style={{ fontSize: 12, color: '#8080A8', marginBottom: 16 }}>
        Download NCERT PDFs (Classes 1–12) and build the AI knowledge index.
        Total chapters in manifest: <strong style={{ color: '#B8B4FF' }}>{totalChapterCount()}</strong>
      </p>

      {/* Storage path */}
      {vaultPath && (
        <div style={{ fontSize: 11, color: '#505070', marginBottom: 14, fontFamily: 'monospace', wordBreak: 'break-all' }}>
          📂 {vaultPath}
        </div>
      )}

      {/* Class filter chips */}
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 12, color: '#A0A0C0', marginBottom: 8 }}>
          Filter by class (leave empty for all):
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {CLASS_FILTER_OPTIONS.map((c) => (
            <button
              key={c}
              onClick={() => toggleClass(c)}
              style={{
                padding: '4px 10px',
                borderRadius: 6,
                fontSize: 12,
                border: selectedClasses.includes(c) ? '1px solid #6C63FF' : '1px solid #2A2A40',
                background: selectedClasses.includes(c) ? 'rgba(108,99,255,0.15)' : 'transparent',
                color: selectedClasses.includes(c) ? '#B8B4FF' : '#606080',
                cursor: 'pointer',
              }}
            >
              Class {c}
            </button>
          ))}
        </div>
      </div>

      {/* Progress bar */}
      {(downloading || (dl && dl.done > 0)) && (
        <div style={{ marginBottom: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#8080A8', marginBottom: 4 }}>
            <span>PDFs downloaded</span>
            <span>{dl?.done ?? 0} / {dl?.total ?? '?'} ({progressPct.toFixed(1)}%)</span>
          </div>
          <div style={{ background: '#1A1A2E', borderRadius: 4, height: 8, overflow: 'hidden' }}>
            <div
              style={{
                height: '100%',
                width: `${Math.min(progressPct, 100)}%`,
                background: 'linear-gradient(90deg, #6C63FF, #00D9FF)',
                transition: 'width 0.4s ease',
                borderRadius: 4,
              }}
            />
          </div>
          {dl?.failed ? (
            <div style={{ fontSize: 11, color: '#FF6B6B', marginTop: 4 }}>{dl.failed} failed (will retry)</div>
          ) : null}
        </div>
      )}

      {/* Index stats */}
      {ix && ix.length > 0 && (() => {
        const totalChunks = ix.reduce((s, c) => s + c.chunks, 0)
        return (
          <div style={{ fontSize: 12, color: '#8080A8', marginBottom: 14 }}>
            Index: <strong style={{ color: '#00D9FF' }}>{totalChunks.toLocaleString()}</strong> chunks
            {ix.length > 0 ? ` across ${ix.length} collections` : ''}
          </div>
        )
      })()}

      {/* Status message */}
      {statusMsg && (
        <div style={{
          fontSize: 12, color: statusMsg.startsWith('Error') ? '#FF6B6B' : '#00D9FF',
          marginBottom: 14, padding: '8px 12px', background: 'rgba(0,217,255,0.05)',
          borderRadius: 6, border: '1px solid rgba(0,217,255,0.1)',
        }}>
          {statusMsg}
        </div>
      )}

      {/* Action buttons */}
      <div style={{ display: 'flex', gap: 10 }}>
        <Button
          variant="primary"
          onClick={startDownload}
          disabled={downloading || ingesting}
          style={{ fontSize: 13 }}
        >
          {downloading ? '⬇ Downloading…' : '⬇ Download PDFs'}
        </Button>
        <Button
          variant="secondary"
          onClick={startIngest}
          disabled={downloading || ingesting}
          style={{ fontSize: 13 }}
        >
          {ingesting ? '⚙ Building Index…' : '⚙ Build AI Index'}
        </Button>
      </div>
    </Card>
  )
}
