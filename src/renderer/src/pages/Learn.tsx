import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Card } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { ProgressBar } from '../components/ui/ProgressBar'
import { Badge } from '../components/ui/Badge'
import { Skeleton } from '../components/ui/Skeleton'
import { WalkthroughTip } from '../components/ui/WalkthroughTip'
import { AvatarView } from '../components/avatar/AvatarView'
import { SpeechBubble } from '../components/avatar/SpeechBubble'
import { WorkspacePanel } from '../components/workspace/WorkspacePanel'
import { DoubtButton } from '../components/lesson/DoubtButton'
import { ExercisePanel } from '../components/lesson/ExercisePanel'
import { NotePanel, extractKeyPoints, shouldTriggerNoteMode } from '../components/lesson/NotePanel'
import type { KeyPoint } from '../components/lesson/NotePanel'
import { AgentProgressSidebar } from '../components/lesson/AgentProgressSidebar'
import { useLesson } from '../hooks/useLesson'
import { useTTSQueue } from '../hooks/useTTSQueue'
import { useSettingsStore } from '../store/settingsStore'
import { useStudentStore } from '../store/studentStore'
import { useContextBridge } from '../hooks/useContextBridge'
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts'
import { COLORS, SUBJECT_EMOJI } from '../../../shared/constants'
import { Play, StepForward, Pause, Volume2, VolumeX, ArrowLeft, CheckCircle, XCircle, ChevronDown, Lightbulb, BookOpen, PenLine, SkipForward, Mic } from 'lucide-react'
import type { GestureType } from '../components/avatar/GestureController'

// ── Local types ───────────────────────────────────────────────────────────────
interface QuizQuestion {
  question:    string
  options:     { A: string; B: string; C: string; D: string }
  answer:      string
  explanation: string
}

// ── Types ────────────────────────────────────────────────────────────────────
interface RouteState {
  classNum:     number
  subject:      string
  chapterIndex: number
  chapterTitle: string
}

// ── TTS helper ───────────────────────────────────────────────────────────────
async function speakText(text: string, voice: string, speed: number, volume: number): Promise<void> {
  try {
    const result = await window.eduvex.ttsSpeak(text, voice, speed)
    if (result.ok && result.audio_b64 && result.engine === 'kokoro') {
      const bytes = atob(result.audio_b64)
      const buf   = new Uint8Array(bytes.length)
      for (let i = 0; i < bytes.length; i++) buf[i] = bytes.charCodeAt(i)
      const blob  = new Blob([buf], { type: 'audio/wav' })
      const url   = URL.createObjectURL(blob)
      const audio = new Audio(url)
      audio.volume = volume
      await new Promise<void>((resolve, reject) => {
        audio.onended = () => resolve()
        audio.onerror = () => reject(new Error('Audio playback failed'))
        audio.play().catch(reject)
      })
      return
    }
  } catch { /* fallthrough to web speech */ }

  // Web Speech API fallback — wrapped in Promise so callers can await completion
  if ('speechSynthesis' in window) {
    // Ensure voices are loaded (Chrome lazy-loads them)
    if (window.speechSynthesis.getVoices().length === 0) {
      await new Promise<void>((resolve) => {
        const onVoices = () => { window.speechSynthesis.removeEventListener('voiceschanged', onVoices); resolve() }
        window.speechSynthesis.addEventListener('voiceschanged', onVoices)
        // Timeout in case voiceschanged never fires (Firefox)
        setTimeout(resolve, 500)
      })
    }
    window.speechSynthesis.cancel() // clear any stuck queue
    const utt = new SpeechSynthesisUtterance(text)
    utt.rate   = speed
    utt.volume = volume
    await new Promise<void>((resolve) => {
      utt.onend   = () => resolve()
      utt.onerror = () => resolve() // don't throw on TTS errors — degrade gracefully
      window.speechSynthesis.speak(utt)
    })
  }
}

// ── Main component ───────────────────────────────────────────────────────────
export function Learn() {
  const location = useLocation()
  const navigate = useNavigate()
  const routeState = (location.state ?? {}) as Partial<RouteState>

  const lesson     = useLesson()
  const ttsEnabled = useSettingsStore((s) => s.ttsEnabled)
  const ttsVoice   = useSettingsStore((s) => s.ttsVoice)
  const ttsSpeed   = useSettingsStore((s) => s.ttsSpeed)
  const ttsVolume  = useSettingsStore((s) => s.ttsVolume)
  const toggleTts  = useSettingsStore((s) => s.toggleTts)
  const professorName = useStudentStore((s) => s.professorName)
  const language      = useStudentStore((s) => s.language)
  const studentClassNum = useStudentStore((s) => s.classNum) ?? 3

  const [doubtText, setDoubtText]       = useState('')
  const [showDoubt, setShowDoubt]       = useState(false)
  const [showExercise, setShowExercise] = useState(false)
  const [showNote, setShowNote]         = useState(false)
  const [noteKeyPoints, setNoteKeyPoints] = useState<KeyPoint[]>([])
  const [speaking, setSpeaking]         = useState(false)
  const [gesture, setGesture]         = useState<GestureType>('idle')
  const [doubtAttempt, setDoubtAttempt] = useState(0)
  const [p5Code, setP5Code]           = useState<string | undefined>()
  const [p5Loading, setP5Loading]     = useState(false)
  // Phase 4 state
  const [manimB64, setManimB64]       = useState<string | undefined>()
  const [manimLoading, setManimLoading] = useState(false)
  const [diagramSvg, setDiagramSvg]  = useState<string | undefined>()
  const [molecule, setMolecule]       = useState<string | undefined>()
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([])
  const [quizLoading, setQuizLoading] = useState(false)
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, string>>({})
  const [showAnswers, setShowAnswers]  = useState<Record<number, boolean>>({})
  const [showInsight, setShowInsight]  = useState(false)
  const chatEndRef                    = useRef<HTMLDivElement>(null)

  const { status, subject, chapterTitle, steps, currentStepIndex, transcript,
    loadingProgress, loadingStage, quizDifficulty, consecutiveWrong,
    textbookPreview } = lesson

  // Map adaptive difficulty 1/2/3 → string for the quiz generator
  const DIFF_LABEL = { 1: 'easy', 2: 'medium', 3: 'hard' } as const
  const safeSteps   = steps ?? []
  const currentStep = safeSteps[currentStepIndex]
  const progress    = safeSteps.length > 0 ? Math.round(((currentStepIndex + 1) / safeSteps.length) * 100) : 0
  const emoji       = SUBJECT_EMOJI[subject] ?? '📚'

  // ── TTS Queue for Preview Mode (paragraph-level playback with barge-in) ──
  const previewParagraphs = useMemo(
    () => textbookPreview ? textbookPreview.split(/\n\n+/).map(p => p.trim()).filter(Boolean) : [],
    [textbookPreview],
  )

  const ttsQueue = useTTSQueue({
    voice:      ttsVoice,
    speed:      ttsSpeed,
    volume:     ttsVolume,
    ttsEnabled: ttsEnabled && status === 'preview',
    onParagraphStart: () => setGesture('talking'),
    onBargeIn: () => {
      setGesture('thinking') // Vex pauses and listens
    },
    onAllDone: () => {
      setGesture('idle')
    },
  })

  // Auto-start TTS when preview text arrives
  useEffect(() => {
    if (status === 'preview' && previewParagraphs.length > 0 && ttsEnabled) {
      ttsQueue.speakParagraphs(previewParagraphs)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, previewParagraphs.length, ttsEnabled])

  // Stop TTS queue when leaving preview
  useEffect(() => {
    if (status !== 'preview') {
      ttsQueue.stop()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status])

  // Reset insight panel on step change
  useEffect(() => { setShowInsight(false) }, [currentStepIndex])

  // Auto-trigger note-taking mode when lesson step flags it
  useEffect(() => {
    if (status !== 'active' || !currentStep?.content) return
    if (shouldTriggerNoteMode(currentStep.content as string)) {
      setNoteKeyPoints(extractKeyPoints(currentStep.content as string))
      setShowNote(true)
    }
  }, [currentStepIndex, status]) // eslint-disable-line react-hooks/exhaustive-deps

  // Context Bridge — polls workspace state → Teacher Agent every 500ms (P3-08)
  const vizTool   = (currentStep?.visualization as { tool?: string } | undefined)?.tool
  const vizConfig = (currentStep?.visualization as { config?: Record<string, unknown> } | undefined)?.config ?? {}
  const { state: _wsState } = useContextBridge(vizTool, vizConfig)

  // P8-16: Keyboard shortcuts (Space=pause, →=next, ←=prev, R=repeat, Esc=close)
  useKeyboardShortcuts({
    disabled: status !== 'active',
    onNext:   () => lesson.nextStep(),
    onPause:  () => lesson.setStatus('paused'),
    onRepeat: () => {
      // Replay TTS for current step
      if (currentStep?.content) {
        window.eduvex?.ttsSpeak?.(currentStep.content as string)
      }
    },
    onEscape: () => setShowDoubt(false),
  })

  // Build a stable key for the current route to detect chapter changes
  const routeKey = `${routeState.classNum}-${routeState.subject}-${routeState.chapterIndex}`

  // Reset lesson store when navigating to Learn with NEW route state (different chapter)
  const prevRouteKeyRef = useRef(routeKey)
  useEffect(() => {
    if (prevRouteKeyRef.current !== routeKey && routeState.classNum && routeState.subject) {
      prevRouteKeyRef.current = routeKey
      lesson.cancelLesson()
    }
  }, [routeKey]) // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-start when navigated from Dashboard with route state
  useEffect(() => {
    if (routeState.classNum && routeState.subject && status === 'idle') {
      lesson.startLesson(
        routeState.classNum,
        routeState.subject,
        routeState.chapterIndex ?? 0,
        routeState.chapterTitle ?? '',
      )
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey, status])

  // Speak current step when it changes; update avatar gesture
  useEffect(() => {
    if (status !== 'active' || !currentStep?.content) return
    const isQuiz = currentStep.type === 'quiz'
    setGesture(isQuiz ? 'thinking' : 'talking')
    if (!ttsEnabled) { setGesture(isQuiz ? 'thinking' : 'idle'); return }
    setSpeaking(true)
    speakText(currentStep.content, ttsVoice, ttsSpeed, ttsVolume).finally(() => {
      setSpeaking(false)
      setGesture('idle')
    })
  }, [currentStepIndex, status]) // eslint-disable-line react-hooks/exhaustive-deps

  // Clear stale visualization state when switching steps
  useEffect(() => {
    if (status !== 'active') return
    const tool = (currentStep?.visualization as Record<string, string> | undefined)?.tool
    if (tool !== 'p5' && tool !== 'p5js') { setP5Code(undefined); setP5Loading(false) }
    if (tool !== 'manim') { setManimB64(undefined); setManimLoading(false) }
    if (tool !== 'diagram') { setDiagramSvg(undefined) }
    if (tool !== 'molecule' && tool !== 'molstar' && tool !== 'chemistry3d' && tool !== 'biology3d') {
      setMolecule(undefined)
    }
  }, [currentStepIndex, status]) // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-trigger OpenClaw for ANY step with p5 visualization (not just visualize type)
  useEffect(() => {
    if (status !== 'active' || !currentStep) return
    const viz = currentStep.visualization as Record<string, unknown> | undefined
    const tool = (viz as Record<string, string> | undefined)?.tool
    if (tool !== 'p5' && tool !== 'p5js') return  // only for p5 sims
    setP5Code(undefined)
    setP5Loading(true)
    // Use enriched concept from ToolAssistant if available, else fall back to content
    const config = (viz?.config as Record<string, string>) ?? {}
    const concept = config.concept || currentStep.content?.slice(0, 200) || ''
    window.eduvex.openclawRun({
      action:  'p5',
      concept,
      subject: subject,
      context: `Class ${routeState.classNum ?? 9} ${subject}. Make it colorful, animated, and educational.`,
    }).then((res) => {
      if (res.ok && res.code) setP5Code(res.code)
    }).catch(console.error).finally(() => setP5Loading(false))
  }, [currentStepIndex, status]) // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-trigger Manim render for manim visualization steps (P4)
  useEffect(() => {
    if (status !== 'active') return
    const tool = (currentStep?.visualization as Record<string, string> | undefined)?.tool
    if (tool !== 'manim') return
    setManimB64(undefined)
    setManimLoading(true)
    window.eduvex.manimRender({
      concept: currentStep?.content?.slice(0, 200) ?? '',
      subject: subject,
      quality: 'l',
    }).then((res) => {
      if (res.ok && res.video_b64) setManimB64(res.video_b64)
    }).catch(console.error).finally(() => setManimLoading(false))
  }, [currentStepIndex, status]) // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-trigger DiagramAgent for diagram/molecule steps (P4)
  useEffect(() => {
    if (status !== 'active') return
    const viz = currentStep?.visualization as Record<string, unknown> | undefined
    const tool = (viz as Record<string, string> | undefined)?.tool
    const config = (viz?.config as Record<string, unknown>) ?? {}

    if (tool === 'diagram') {
      setDiagramSvg(undefined)
      window.eduvex.generateDiagram({
        concept: (config.concept as string) || (config.molecule as string) || currentStep?.content?.slice(0, 100) || '',
        subject: subject,
      }).then((res) => {
        if (res.ok && res.svg) setDiagramSvg(res.svg)
      }).catch(console.error)
    } else if (tool === 'molecule' || tool === 'molstar' || tool === 'biology3d' || tool === 'chemistry3d') {
      const mol = (config.molecule as string) || subject
      setMolecule(mol)
    } else {
      setMolecule(undefined)
    }
  }, [currentStepIndex, status]) // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-generate quiz questions when step.type === 'quiz' (P4)
  useEffect(() => {
    if (status !== 'active' || currentStep?.type !== 'quiz') return
    setQuizQuestions([])
    setSelectedAnswers({})
    setShowAnswers({})
    setQuizLoading(true)

    // Fallback: parse MCQ from the step content itself (Director embeds Q/A/B/C/D)
    const parseQuizFromContent = (text: string): QuizQuestion[] => {
      // Match patterns like "A) option B) option C) option D) option. Answer: A"
      const qMatch = text.match(/^(.+?)\s*(?:A[).])/s)
      const optA   = text.match(/A[).:]\s*(.+?)\s*(?=B[).:])/s)?.[1]?.trim()
      const optB   = text.match(/B[).:]\s*(.+?)\s*(?=C[).:])/s)?.[1]?.trim()
      const optC   = text.match(/C[).:]\s*(.+?)\s*(?=D[).:])/s)?.[1]?.trim()
      const optD   = text.match(/D[).:]\s*(.+?)\s*(?=(?:Answer|Ans|Correct)[:\s])/si)?.[1]?.trim()
      const answer = text.match(/(?:Answer|Ans|Correct)[:\s]+([A-D])/i)?.[1]?.trim()
      if (optA && optB && optC && optD && answer) {
        return [{
          question: qMatch?.[1]?.trim() || text.split('\n')[0],
          options: { A: optA, B: optB, C: optC, D: optD },
          answer: answer.toUpperCase(),
          explanation: 'Review the lesson step for details.',
        }]
      }
      return []
    }

    window.eduvex.generateQuiz({
      classNum:     routeState.classNum ?? studentClassNum,
      subject:      subject,
      chapterIndex: routeState.chapterIndex ?? 0,
      topic:        currentStep.content?.slice(0, 150) ?? 'General chapter quiz',
      numQuestions: 4,
      difficulty:   DIFF_LABEL[quizDifficulty as 1 | 2 | 3] ?? 'medium',
    }).then((res) => {
      if (res.ok && res.questions && res.questions.length > 0) {
        setQuizQuestions(res.questions)
      } else {
        // API returned no questions — parse from step content
        const parsed = parseQuizFromContent(currentStep.content ?? '')
        setQuizQuestions(parsed)
      }
    }).catch(() => {
      // API failed — parse quiz from the step content as fallback
      const parsed = parseQuizFromContent(currentStep.content ?? '')
      setQuizQuestions(parsed)
    }).finally(() => setQuizLoading(false))
  }, [currentStepIndex, status]) // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-scroll chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [transcript])

  const handleStart = useCallback(async () => {
    await lesson.startLesson(
      routeState.classNum ?? studentClassNum,
      routeState.subject ?? 'Mathematics',
      routeState.chapterIndex ?? 0,
      routeState.chapterTitle ?? '',
    )
  }, [lesson, routeState, studentClassNum])

  const handleNext = useCallback(() => {
    lesson.nextStep()
  }, [lesson])

  const handleDoubt = useCallback(async () => {
    if (!doubtText.trim()) return
    lesson.addMessage('student', doubtText)
    setDoubtText('')
    setShowDoubt(false)
    setGesture('thinking')

    try {
      const res = await window.eduvex.resolveDoubt({
        question:      doubtText,
        currentStep:   (currentStep as unknown) as Record<string, unknown> | undefined ?? {},
        subject:       subject,
        classNum:      routeState.classNum ?? studentClassNum,
        chapterIndex:  routeState.chapterIndex ?? 0,
        attempt:       doubtAttempt,
      })
      const reply = res.ok && res.response
        ? `[${res.label ?? 'Vex'}] ${res.response}`
        : `Let me re-explain: ${currentStep?.content ?? ''}`
      lesson.addMessage('vex', reply)
      setDoubtAttempt((a) => a + 1)
    } catch {
      lesson.addMessage('vex', 'Let me re-explain that:\n\n' + (currentStep?.content ?? ''))
    } finally {
      setGesture('idle')
    }
  }, [doubtText, currentStep, lesson, subject, routeState, doubtAttempt])

  // ── Idle state ─────────────────────────────────────────────────────────────
  if (status === 'idle') {
    // If no route state (user clicked sidebar Learn with no chapter selected), prompt them to pick a chapter
    const hasRouteState = routeState.subject && routeState.chapterTitle
    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 48 }}>
        <div style={{ textAlign: 'center', maxWidth: 400 }}>
          <div style={{ fontSize: 56, marginBottom: 16 }}>
            {hasRouteState ? (SUBJECT_EMOJI[routeState.subject!] ?? '📚') : '🎓'}
          </div>
          <h2 style={{ fontSize: 22, fontWeight: 700, color: COLORS.textPrimary, marginBottom: 8 }}>
            {hasRouteState ? routeState.chapterTitle : 'Pick a chapter first'}
          </h2>
          {hasRouteState && routeState.subject && (
            <p style={{ fontSize: 14, color: COLORS.textSecondary, marginBottom: 8 }}>
              Class {routeState.classNum} · {routeState.subject}
            </p>
          )}
          <p style={{ fontSize: 13, color: COLORS.textSecondary, marginBottom: 28 }}>
            {hasRouteState
              ? 'Vex will generate a personalised lesson using your NCERT vault.'
              : 'Go to the Dashboard and select a subject, then pick a chapter to start learning.'}
          </p>
          {hasRouteState ? (
            <Button variant="primary" size="lg" onClick={handleStart} icon={<Play size={16} />} style={{ width: '100%', justifyContent: 'center' }}>
              Start Lesson
            </Button>
          ) : (
            <Button variant="primary" size="lg" onClick={() => navigate('/dashboard')} icon={<BookOpen size={16} />} style={{ width: '100%', justifyContent: 'center' }}>
              Choose a Chapter
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={() => navigate('/dashboard')} icon={<ArrowLeft size={14} />} style={{ width: '100%', justifyContent: 'center', marginTop: 12 }}>
            Back to Dashboard
          </Button>
        </div>
      </div>
    )
  }

  // ── Loading ─────────────────────────────────────────────────────────────────
  if (status === 'loading') {
    const loadEmoji = routeState.subject ? (SUBJECT_EMOJI[routeState.subject] ?? '📚') : '🎓'
    const pct       = Math.min(Math.max(loadingProgress, 0), 100)
    const stage     = loadingStage || 'Starting Vex…'

    // Extract ETA from stage string if present (format: "... (~15s remaining)")
    const etaMatch = stage.match(/\(~(\d+)s remaining\)/)
    const etaText  = etaMatch ? `${etaMatch[1]}s remaining` : null

    // Pipeline steps for visual progress tracker
    const pipelineSteps = [
      { label: 'Cache check',     minPct: 0,   icon: '🔍' },
      { label: 'NCERT vault',     minPct: 10,  icon: '📖' },
      { label: 'AI generation',   minPct: 30,  icon: '🧠' },
      { label: 'Teacher rewrite', minPct: 55,  icon: '👩‍🏫' },
      { label: 'Skill enrichment',minPct: 70,  icon: '⚡' },
      { label: 'Ready!',          minPct: 90,  icon: '✅' },
    ]
    const activeIdx = pipelineSteps.reduce((acc, s, i) => pct >= s.minPct ? i : acc, 0)

    return (
      <div style={{
        flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 48, flexDirection: 'column', gap: 24,
      }}>

        {/* Subject icon */}
        <div style={{
          width: 72, height: 72, borderRadius: '50%',
          background: 'radial-gradient(ellipse at center, rgba(108,99,255,0.18) 0%, transparent 70%)',
          border: `2px solid ${COLORS.border}`,
          display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 32,
        }}>
          {loadEmoji}
        </div>

        {/* Title + chapter */}
        <div style={{ textAlign: 'center' }}>
          <p style={{ fontSize: 18, fontWeight: 700, color: COLORS.textPrimary, marginBottom: 6 }}>
            Vex is preparing your lesson…
          </p>
          <p style={{ fontSize: 13, color: COLORS.primary, fontWeight: 500 }}>
            {routeState.chapterTitle || `Chapter ${(routeState.chapterIndex ?? 0) + 1}`}
          </p>
        </div>

        {/* Pipeline step indicators */}
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center' }}>
          {pipelineSteps.map((s, i) => (
            <div key={i} style={{
              display: 'flex', alignItems: 'center', gap: 4, padding: '4px 10px',
              borderRadius: 20, fontSize: 11, fontWeight: 500,
              background: i === activeIdx ? 'rgba(108,99,255,0.18)' : i < activeIdx ? 'rgba(76,175,80,0.12)' : 'rgba(255,255,255,0.04)',
              color: i === activeIdx ? '#B8B4FF' : i < activeIdx ? '#81C784' : COLORS.textDisabled,
              border: `1px solid ${i === activeIdx ? 'rgba(108,99,255,0.35)' : 'transparent'}`,
              transition: 'all 0.4s ease',
            }}>
              <span>{s.icon}</span>
              <span>{s.label}</span>
              {i < activeIdx && <span>✓</span>}
            </div>
          ))}
        </div>

        {/* Real-time progress bar */}
        <div style={{ width: '100%', maxWidth: 420 }}>
          {/* Stage label + percentage + ETA */}
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, alignItems: 'baseline' }}>
            <span style={{ fontSize: 12, color: COLORS.textSecondary, flex: 1 }}>
              {stage.replace(/\s*\(~\d+s remaining\)/, '')}
            </span>
            <div style={{ display: 'flex', gap: 12, alignItems: 'baseline' }}>
              {etaText && (
                <span style={{ fontSize: 11, color: '#FFC83C', fontWeight: 500 }}>
                  ⏱ {etaText}
                </span>
              )}
              <span style={{ fontSize: 12, color: COLORS.primary, fontWeight: 700 }}>{pct}%</span>
            </div>
          </div>
          {/* Track */}
          <div style={{ height: 6, borderRadius: 999, background: COLORS.border, overflow: 'hidden' }}>
            <div style={{
              height: '100%',
              width: `${pct}%`,
              borderRadius: 999,
              background: pct >= 90
                ? 'linear-gradient(90deg, #4CAF50 0%, #81C784 100%)'
                : 'linear-gradient(90deg, #6C63FF 0%, #9B8FFF 100%)',
              transition: 'width 0.8s cubic-bezier(0.4,0,0.2,1)',
              boxShadow: pct >= 90 ? '0 0 8px rgba(76,175,80,0.55)' : '0 0 8px rgba(108,99,255,0.55)',
            }} />
          </div>
          <p style={{ fontSize: 11, color: COLORS.textDisabled, marginTop: 8, textAlign: 'center' }}>
            {pct < 10
              ? 'Checking if lesson is cached — may load instantly!'
              : pct < 50
                ? 'AI is generating a personalised plan — optimised for your laptop (3 LLM calls)'
                : pct < 90
                  ? 'Enhancing with teacher personality & subject expertise…'
                  : 'Almost done, finalising your lesson…'}
          </p>
        </div>

        {/* Skeleton preview */}
        <div style={{ width: '100%', maxWidth: 400, display: 'flex', flexDirection: 'column', gap: 8, opacity: 0.55 }}>
          <Skeleton height={16} width="65%" />
          <Skeleton height={56} />
          <Skeleton height={56} />
          <Skeleton height={36} width="45%" />
        </div>

        <Button
          variant='ghost' size='sm'
          onClick={() => { lesson.cancelLesson(); navigate('/dashboard') }}
          icon={<ArrowLeft size={14} />}
          style={{ justifyContent: 'center' }}
        >
          Cancel
        </Button>

        {/* Agent progress sidebar */}
        <AgentProgressSidebar progress={loadingProgress} stage={loadingStage} status={status} />
      </div>
    )
  }

  // ── Preview: Vex reads textbook aloud with paragraph highlighting ─────────
  if (status === 'preview') {
    const previewEmoji = routeState.subject ? (SUBJECT_EMOJI[routeState.subject] ?? '📚') : '📖'
    const pct = Math.min(Math.max(loadingProgress, 0), 100)
    const currentParaText = ttsQueue.currentIndex >= 0 && ttsQueue.currentIndex < previewParagraphs.length
      ? previewParagraphs[ttsQueue.currentIndex]?.slice(0, 120) + (previewParagraphs[ttsQueue.currentIndex]?.length > 120 ? '…' : '')
      : 'Let me read through your textbook…'

    return (
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden', position: 'relative' }}>

        {/* Left: Avatar reading with dynamic speech bubble */}
        <div style={{
          width: '35%', minWidth: 240, maxWidth: 360,
          borderRight: `1px solid ${COLORS.border}`,
          display: 'flex', flexDirection: 'column',
        }}>
          <AvatarView
            speaking={ttsQueue.speaking && !ttsQueue.paused}
            gesture={ttsQueue.bargedIn ? 'thinking' : (ttsQueue.speaking ? 'talking' : 'idle')}
            style={{ flex: 1, minHeight: 0 }}
          />
          <div style={{ position: 'absolute', bottom: '28%', left: 0, right: 0, pointerEvents: 'none', width: '35%' }}>
            <SpeechBubble
              text={ttsQueue.bargedIn
                ? "I'm listening… say 'skip' to move on, or I'll continue when you're ready."
                : currentParaText}
              speaking={ttsQueue.speaking && !ttsQueue.paused}
              visible={true}
            />
          </div>

          {/* TTS Controls */}
          <div style={{
            padding: '12px 16px',
            borderTop: `1px solid ${COLORS.border}`,
            background: COLORS.surface,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
              <span style={{ fontSize: 18 }}>{previewEmoji}</span>
              <span style={{ fontSize: 13, fontWeight: 600, color: COLORS.textPrimary }}>
                {routeState.subject}
              </span>
              <span style={{ fontSize: 11, color: COLORS.textSecondary, marginLeft: 'auto' }}>
                {routeState.chapterTitle}
              </span>
            </div>

            {/* Playback controls */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                onClick={() => ttsQueue.paused ? ttsQueue.resume() : ttsQueue.pause()}
                style={{
                  background: 'rgba(108,99,255,0.15)', border: 'none', borderRadius: 8,
                  padding: '6px 12px', cursor: 'pointer', display: 'flex', alignItems: 'center',
                  gap: 4, color: COLORS.primary, fontSize: 11, fontWeight: 600,
                }}
              >
                {ttsQueue.paused ? <Play size={12} /> : <Pause size={12} />}
                {ttsQueue.paused ? 'Resume' : 'Pause'}
              </button>
              <button
                onClick={() => ttsQueue.skip()}
                title="Skip paragraph"
                style={{
                  background: 'rgba(108,99,255,0.1)', border: 'none', borderRadius: 8,
                  padding: '6px 10px', cursor: 'pointer', display: 'flex', alignItems: 'center',
                  gap: 4, color: COLORS.textSecondary, fontSize: 11,
                }}
              >
                <SkipForward size={12} />
                Skip
              </button>
              <button
                onClick={() => ttsQueue.skipAll()}
                title="Skip all reading"
                style={{
                  background: 'none', border: `1px solid ${COLORS.border}`, borderRadius: 8,
                  padding: '6px 10px', cursor: 'pointer', color: COLORS.textSecondary, fontSize: 11,
                }}
              >
                Skip All
              </button>

              {/* TTS toggle */}
              <button
                onClick={toggleTts}
                title={ttsEnabled ? 'Mute' : 'Unmute'}
                style={{
                  marginLeft: 'auto', background: 'none', border: 'none',
                  cursor: 'pointer', color: ttsEnabled ? COLORS.primary : COLORS.textSecondary,
                  padding: 4, lineHeight: 0,
                }}
              >
                {ttsEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
              </button>
            </div>

            {/* Reading progress */}
            {previewParagraphs.length > 0 && (
              <div style={{ marginTop: 8 }}>
                <div style={{ height: 3, borderRadius: 999, background: COLORS.border, overflow: 'hidden' }}>
                  <div style={{
                    height: '100%',
                    width: `${Math.max(((ttsQueue.currentIndex + 1) / previewParagraphs.length) * 100, 0)}%`,
                    borderRadius: 999,
                    background: 'linear-gradient(90deg, #6C63FF 0%, #9B8FFF 100%)',
                    transition: 'width 0.5s ease',
                  }} />
                </div>
                <div style={{ fontSize: 10, color: COLORS.textDisabled, marginTop: 2 }}>
                  Reading paragraph {Math.max(ttsQueue.currentIndex + 1, 1)} / {previewParagraphs.length}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Textbook with paragraph highlighting */}
        <div style={{
          flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden',
        }}>
          {/* Header bar */}
          <div style={{
            padding: '12px 20px', borderBottom: `1px solid ${COLORS.border}`,
            background: COLORS.surface, display: 'flex', alignItems: 'center',
            justifyContent: 'space-between',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <BookOpen size={16} color={COLORS.primary} />
              <span style={{ fontSize: 14, fontWeight: 600, color: COLORS.textPrimary }}>
                NCERT Textbook — {routeState.chapterTitle}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              {/* Barge-in indicator */}
              {ttsQueue.bargedIn && (
                <div style={{
                  display: 'flex', alignItems: 'center', gap: 4, padding: '4px 10px',
                  borderRadius: 20, background: 'rgba(255,152,0,0.15)',
                  fontSize: 11, fontWeight: 500, color: '#FFB74D',
                }}>
                  <Mic size={10} />
                  Listening…
                </div>
              )}
              {/* Lesson generation progress pill */}
              <div style={{
                display: 'flex', alignItems: 'center', gap: 6, padding: '4px 10px',
                borderRadius: 20, background: 'rgba(108,99,255,0.12)',
                fontSize: 11, fontWeight: 500, color: '#B8B4FF',
              }}>
                <div style={{
                  width: 6, height: 6, borderRadius: '50%',
                  background: pct < 90 ? '#6C63FF' : '#4CAF50',
                  animation: pct < 90 ? 'pulse 1.5s infinite' : 'none',
                }} />
                {pct < 90
                  ? `Vex preparing lesson… ${pct}%`
                  : 'Lesson almost ready!'}
              </div>
            </div>
          </div>

          {/* Textbook content with paragraph highlighting */}
          <div style={{
            flex: 1, overflowY: 'auto', padding: '24px 32px',
            lineHeight: 1.8, fontSize: 14, color: COLORS.textPrimary,
          }}>
            <div style={{
              maxWidth: 640, margin: '0 auto',
              background: 'rgba(255,255,255,0.02)', borderRadius: 12,
              padding: '24px 28px', border: `1px solid ${COLORS.border}`,
            }}>
              <div style={{
                fontSize: 11, fontWeight: 600, textTransform: 'uppercase' as const,
                color: COLORS.primary, letterSpacing: 1.2, marginBottom: 16,
              }}>
                📖 From your NCERT textbook
              </div>
              {previewParagraphs.map((para, i) => {
                const isCurrent = i === ttsQueue.currentIndex
                const isRead = ttsQueue.currentIndex >= 0 && i < ttsQueue.currentIndex
                const isUnread = ttsQueue.currentIndex >= 0 && i > ttsQueue.currentIndex

                return (
                  <motion.p
                    key={i}
                    initial={{ opacity: 0.4 }}
                    animate={{
                      opacity: isCurrent ? 1 : isRead ? 0.5 : isUnread ? 0.35 : 0.8,
                      scale: isCurrent ? 1 : 1,
                    }}
                    transition={{ duration: 0.5 }}
                    style={{
                      marginBottom: 16,
                      fontSize: 14,
                      lineHeight: 1.85,
                      color: isCurrent ? COLORS.textPrimary : isRead ? COLORS.textSecondary : COLORS.textPrimary,
                      padding: '8px 12px',
                      borderRadius: 8,
                      borderLeft: isCurrent ? `3px solid ${COLORS.primary}` : '3px solid transparent',
                      background: isCurrent ? 'rgba(108,99,255,0.06)' : 'transparent',
                      transition: 'all 0.3s ease',
                      cursor: 'pointer',
                    }}
                    onClick={() => {
                      // Click a paragraph to jump there
                      if (i !== ttsQueue.currentIndex) {
                        ttsQueue.stop()
                        ttsQueue.speakParagraphs(previewParagraphs.slice(i))
                      }
                    }}
                  >
                    {para}
                  </motion.p>
                )
              })}
            </div>

            {/* Transition hint */}
            <div style={{
              textAlign: 'center', marginTop: 24, padding: '12px 20px',
              borderRadius: 12, background: pct >= 90
                ? 'rgba(76,175,80,0.08)' : 'rgba(108,99,255,0.06)',
              border: `1px solid ${pct >= 90 ? 'rgba(76,175,80,0.2)' : 'rgba(108,99,255,0.15)'}`,
            }}>
              <p style={{
                fontSize: 12, color: pct >= 90 ? '#81C784' : COLORS.textSecondary,
                margin: 0, fontWeight: 500,
              }}>
                {pct >= 90
                  ? '✅ Your personalised lesson is ready! Transitioning…'
                  : `🧠 Vex is reading aloud while preparing your lesson (${pct}%)`}
              </p>
            </div>
          </div>

          {/* Bottom progress bar — lesson generation */}
          <div style={{
            padding: '8px 20px', borderTop: `1px solid ${COLORS.border}`,
            background: COLORS.surface,
          }}>
            <div style={{ height: 4, borderRadius: 999, background: COLORS.border, overflow: 'hidden' }}>
              <div style={{
                height: '100%',
                width: `${pct}%`,
                borderRadius: 999,
                background: pct >= 90
                  ? 'linear-gradient(90deg, #4CAF50 0%, #81C784 100%)'
                  : 'linear-gradient(90deg, #6C63FF 0%, #9B8FFF 100%)',
                transition: 'width 0.8s cubic-bezier(0.4,0,0.2,1)',
              }} />
            </div>
            <div style={{
              display: 'flex', justifyContent: 'space-between', marginTop: 4,
              fontSize: 10, color: COLORS.textDisabled,
            }}>
              <span>{loadingStage.replace(/\s*\(~\d+s remaining\)/, '')}</span>
              <span>{pct}%</span>
            </div>
          </div>
        </div>

        {/* Agent progress sidebar */}
        <AgentProgressSidebar progress={loadingProgress} stage={loadingStage} status={status} />
      </div>
    )
  }

  // ── Active lesson ──────────────────────────────────────────────────────────
  return (
    <div style={{ flex: 1, display: 'flex', overflow: 'hidden', position: 'relative' }}>

      {/* ── Left: Avatar panel ─────────────────────────────────────────────── */}
      <div style={{
        width: '35%', minWidth: 240, maxWidth: 360,
        borderRight: `1px solid ${COLORS.border}`,
        display: 'flex', flexDirection: 'column',
      }}>
        {/* Avatar area + speech bubble overlay */}
        <div style={{ flex: 1, position: 'relative' }}>
          <AvatarView speaking={speaking} gesture={gesture} style={{ flex: 1, minHeight: 0 }} />
          {/* Speech bubble anchor — sits at 72% height so bubble floats above avatar face */}
          <div style={{ position: 'absolute', bottom: '28%', left: 0, right: 0, pointerEvents: 'none' }}>
            <SpeechBubble
              text={currentStep?.content ?? ''}
              speaking={speaking}
              visible={status === 'active' && !!currentStep}
            />
          </div>
        </div>

        {/* Step meta */}
        <div style={{ padding: '12px 16px', borderTop: `1px solid ${COLORS.border}`, background: COLORS.surface }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 18 }}>{emoji}</span>
              <span style={{ fontSize: 13, fontWeight: 600, color: COLORS.textPrimary }}>{subject}</span>
            </div>
            <button
              onClick={toggleTts}
              title={ttsEnabled ? 'Mute TTS' : 'Enable TTS'}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: ttsEnabled ? COLORS.primary : COLORS.textSecondary, padding: 4, lineHeight: 0 }}
            >
              {ttsEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
            </button>
          </div>
          <ProgressBar value={progress} label={`Step ${currentStepIndex + 1} / ${safeSteps.length}`} height={4} />
        </div>
      </div>

      {/* ── Right: lesson content + chat ─────────────────────────────────── */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>

        {/* Chapter title bar */}
        <div style={{ padding: '10px 18px', borderBottom: `1px solid ${COLORS.border}`, display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
          <button onClick={() => navigate('/dashboard')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: COLORS.textSecondary, lineHeight: 0, padding: 4 }}>
            <ArrowLeft size={15} />
          </button>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 11, color: COLORS.textSecondary, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Class {routeState.classNum} · {subject}
            </div>
            <div style={{ fontSize: 14, fontWeight: 600, color: COLORS.textPrimary }}>{chapterTitle}</div>
          </div>
          {/* Note-taking button */}
          <button
            onClick={() => {
              setNoteKeyPoints(extractKeyPoints(currentStep?.content as string ?? ''))
              setShowNote(true)
            }}
            title="Make Notes"
            style={{
              display: 'flex', alignItems: 'center', gap: 5,
              padding: '5px 10px', borderRadius: 7,
              border: `1px solid ${showNote ? '#FFC83C' : COLORS.border}`,
              background: showNote ? 'rgba(255,200,60,0.1)' : 'transparent',
              color: showNote ? '#FFC83C' : COLORS.textSecondary,
              fontSize: 12, fontWeight: 500, cursor: 'pointer',
            }}
          >
            <PenLine size={13} />
            Notes
          </button>
          {/* Exercise Help button */}
          <button
            onClick={() => setShowExercise((v) => !v)}
            title="NCERT Exercise Help"
            style={{
              display: 'flex', alignItems: 'center', gap: 5,
              padding: '5px 10px', borderRadius: 7,
              border: `1px solid ${showExercise ? '#6C63FF' : COLORS.border}`,
              background: showExercise ? 'rgba(108,99,255,0.12)' : 'transparent',
              color: showExercise ? '#B8B4FF' : COLORS.textSecondary,
              fontSize: 12, fontWeight: 500, cursor: 'pointer',
            }}
          >
            <BookOpen size={13} />
            Exercise
          </button>
          <Badge variant={currentStep?.type === 'quiz' ? 'warning' : 'primary'}>
            {currentStep?.type?.toUpperCase() ?? ''}
          </Badge>
        </div>

        {/* Content area */}
        <div style={{ flex: 1, overflowY: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <AnimatePresence mode="wait">
            <motion.div
              key={currentStepIndex}
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -16 }}
              transition={{ duration: 0.25 }}
            >
              <Card glow="primary" padding={22}>
                <p style={{ fontSize: 15, color: COLORS.textPrimary, lineHeight: 1.75, whiteSpace: 'pre-wrap' }}>
                  {currentStep?.content}
                </p>
              </Card>

              {/* Vex's Insight — skill_note enrichment from subject agents */}
              {currentStep?.skill_note && (
                <div style={{ marginTop: 2 }}>
                  <button
                    onClick={() => setShowInsight(v => !v)}
                    style={{
                      width: '100%', display: 'flex', alignItems: 'center', gap: 8,
                      background: 'rgba(108,99,255,0.07)', border: `1px solid ${COLORS.border}`,
                      borderRadius: 10, padding: '8px 14px', cursor: 'pointer',
                      color: COLORS.textSecondary, fontSize: 12,
                    }}
                  >
                    <Lightbulb size={13} color={COLORS.primary} />
                    <span style={{ flex: 1, textAlign: 'left', fontWeight: 500, color: COLORS.primary }}>Vex's Insight</span>
                    <ChevronDown size={13} style={{ transform: showInsight ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
                  </button>
                  {showInsight && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.2 }}
                    >
                      <div style={{
                        marginTop: 4, padding: '12px 14px',
                        background: 'rgba(108,99,255,0.05)',
                        border: `1px solid rgba(108,99,255,0.2)`,
                        borderRadius: '0 0 10px 10px',
                        fontSize: 13, color: COLORS.textSecondary,
                        lineHeight: 1.7, whiteSpace: 'pre-wrap',
                      }}>
                        {currentStep.skill_note}
                      </div>
                    </motion.div>
                  )}
                </div>
              )}
            </motion.div>
          </AnimatePresence>

          {/* Visualization workspace — always shown when step has visualization or p5/manim content is available */}
          {(currentStep?.visualization || currentStep?.type === 'visualize' || p5Code || p5Loading || manimB64 || manimLoading || diagramSvg || molecule) && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3 }}
              style={{ height: 400, flexShrink: 0 }}
            >
              <WorkspacePanel
                activeTool={(currentStep.visualization as {tool?: string} | undefined)?.tool}
                toolConfig={(currentStep.visualization as {config?: Record<string,unknown>} | undefined)?.config ?? {}}
                p5Code={p5Code}
                p5Loading={p5Loading}
                manimB64={manimB64}
                molecule={molecule}
                phetSlug={(currentStep.visualization as {config?: {sim?: string}} | undefined)?.config?.sim ?? 'wave-interference'}
                style={{ height: '100%' }}
              />
            </motion.div>
          )}

          {/* Interactive Quiz MCQ (Phase 4) */}
          {currentStep?.type === 'quiz' && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
              {quizLoading ? (
                <div style={{ padding: 20, textAlign: 'center', color: COLORS.textSecondary, fontSize: 13 }}>
                  ⏳ Vex is preparing quiz questions…
                </div>
              ) : quizQuestions.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {quizQuestions.map((q, qi) => (
                    <Card key={qi} padding={16} style={{ border: `1px solid ${COLORS.border}` }}>
                      <p style={{ fontSize: 14, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 12 }}>
                        Q{qi + 1}. {q.question}
                      </p>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {(['A', 'B', 'C', 'D'] as const).map((opt) => {
                          const selected  = selectedAnswers[qi] === opt
                          const revealed  = showAnswers[qi]
                          const isCorrect = q.answer === opt
                          let bg     = 'rgba(255,255,255,0.03)'
                          let border: string = COLORS.border
                          if (selected && !revealed) { bg = 'rgba(108,99,255,0.15)'; border = COLORS.primary }
                          if (revealed && isCorrect)  { bg = 'rgba(34,211,160,0.12)'; border = '#22D3A0' }
                          if (revealed && selected && !isCorrect) { bg = 'rgba(255,79,106,0.12)'; border = '#FF4F6A' }
                          return (
                            <button
                              key={opt}
                              onClick={() => {
                                if (!showAnswers[qi]) setSelectedAnswers((p) => ({ ...p, [qi]: opt }))
                              }}
                              style={{
                                padding: '8px 12px', borderRadius: 8, border: `1px solid ${border}`,
                                background: bg, color: COLORS.textPrimary, fontSize: 13,
                                textAlign: 'left', cursor: showAnswers[qi] ? 'default' : 'pointer',
                                display: 'flex', alignItems: 'center', gap: 8,
                              }}
                            >
                              <span style={{ fontWeight: 700, color: COLORS.primary, minWidth: 18 }}>{opt}.</span>
                              {q.options[opt]}
                              {revealed && isCorrect && <CheckCircle size={13} color="#22D3A0" style={{ marginLeft: 'auto' }} />}
                              {revealed && selected && !isCorrect && <XCircle size={13} color="#FF4F6A" style={{ marginLeft: 'auto' }} />}
                            </button>
                          )
                        })}
                      </div>
                      {!showAnswers[qi] && selectedAnswers[qi] && (
                        <Button variant="primary" size="sm"
                          onClick={() => {
                            const correct = q.answer === selectedAnswers[qi]
                            // P5 adaptive difficulty update (persists across refreshes via localStorage)
                            lesson.updateQuizResult(correct)
                            // Persist result to SQLite for mastery tracking
                            lesson.submitQuizAnswer(
                              q.question,
                              selectedAnswers[qi] ?? '',
                              q.answer,
                              correct,
                              quizDifficulty,
                            )
                            // P7-04: Young Learner gets dancing; older students get celebrate
                            const classNum = routeState.classNum ?? studentClassNum
                            const successGesture = correct
                              ? (classNum <= 5 ? 'dancing' : 'celebrate') as GestureType
                              : 'thinking' as GestureType
                            setGesture(successGesture)
                            setTimeout(() => setGesture('idle'), 2500)
                            setShowAnswers((p) => ({ ...p, [qi]: true }))

                            // Auto-remediation: when wrong, use dedicated remediation agent
                            if (!correct) {
                              window.eduvex.remediate({
                                question:         q.question,
                                studentAnswer:    selectedAnswers[qi] ?? '',
                                correctAnswer:    q.answer,
                                explanation:      q.explanation ?? '',
                                subject:          subject,
                                classNum,
                                chapterIndex:     routeState.chapterIndex ?? 0,
                                consecutiveWrong: consecutiveWrong,
                                topicContext:     currentStep?.content ?? '',
                              }).then((res) => {
                                if (res?.ok) {
                                  let msg = ''
                                  if (res.diagnosis) msg += `🔍 **What went wrong:** ${res.diagnosis}\n\n`
                                  if (res.prerequisite) msg += `📚 **Prerequisite concept:** ${res.prerequisite}\n\n`
                                  if (res.remedial_content) msg += `💡 **Let me explain:**\n${res.remedial_content}\n\n`
                                  if (res.level_dropped && res.level_dropped > 0) {
                                    msg += `📖 _(Revisited from ${res.level_dropped} class${res.level_dropped > 1 ? 'es' : ''} earlier to build your foundation)_\n\n`
                                  }
                                  if (res.follow_up_quiz) {
                                    msg += `✅ **Quick check:** ${typeof res.follow_up_quiz === 'string' ? res.follow_up_quiz : JSON.stringify(res.follow_up_quiz)}`
                                  }
                                  if (msg) lesson.addMessage('vex', msg)
                                }
                              }).catch(() => { /* remediation failed silently - explanation still shown */ })
                            }
                          }}
                          style={{ marginTop: 10 }}
                        >Check Answer</Button>
                      )}
                      {showAnswers[qi] && q.explanation && (
                        <p style={{ fontSize: 12, color: COLORS.textSecondary, marginTop: 10, borderTop: `1px solid ${COLORS.border}`, paddingTop: 8 }}>
                          💡 {q.explanation}
                        </p>
                      )}
                    </Card>
                  ))}
                </div>
              ) : null}
            </motion.div>
          )}

          {/* Done */}
          {status === 'done' && (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
              <Card glow="cyan" padding={18}>
                <p style={{ fontSize: 15, color: '#22D3A0', fontWeight: 600, textAlign: 'center' }}>
                  🎉 Lesson complete! Great work.
                </p>
                <Button variant="ghost" size="sm" onClick={() => navigate('/dashboard')} style={{ margin: '12px auto 0', display: 'flex' }}>
                  Back to Dashboard
                </Button>
              </Card>
            </motion.div>
          )}

          {/* Chat transcript */}
          {transcript.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 8 }}>
              <div style={{ fontSize: 11, color: COLORS.textSecondary, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Conversation</div>
              {transcript.map((msg, i) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  style={{
                    alignSelf: msg.role === 'vex' ? 'flex-start' : 'flex-end',
                    maxWidth: '85%',
                    padding: '8px 12px',
                    borderRadius: msg.role === 'vex' ? '4px 12px 12px 12px' : '12px 4px 12px 12px',
                    background: msg.role === 'vex' ? COLORS.surface : 'rgba(108,99,255,0.12)',
                    border: `1px solid ${msg.role === 'vex' ? COLORS.border : 'rgba(108,99,255,0.3)'}`,
                    fontSize: 13, color: COLORS.textPrimary, lineHeight: 1.55,
                  }}
                >
                  {msg.role === 'vex' && <span style={{ fontSize: 10, color: COLORS.primary, fontWeight: 700, display: 'block', marginBottom: 3 }}>{professorName.toUpperCase()}</span>}
                  {msg.text}
                </motion.div>
              ))}
              <div ref={chatEndRef} />
            </div>
          )}
        </div>

        {/* Doubt input */}
        {showDoubt && (
          <div style={{ padding: '10px 14px', borderTop: `1px solid ${COLORS.border}`, background: COLORS.surface, flexShrink: 0 }}>
            <input
              type="text"
              value={doubtText}
              onChange={(e) => setDoubtText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleDoubt()}
              placeholder="Type your doubt and press Enter…"
              autoFocus
              style={{
                width: '100%', padding: '8px 12px', borderRadius: 8,
                border: `1px solid ${COLORS.primary}`, background: COLORS.bg,
                color: COLORS.textPrimary, fontSize: 13, outline: 'none', marginBottom: 8,
              }}
            />
            <div style={{ display: 'flex', gap: 8 }}>
              <Button variant="ghost" size="sm" onClick={() => setShowDoubt(false)} style={{ flex: 1, justifyContent: 'center' }}>Cancel</Button>
              <Button variant="primary" size="sm" onClick={handleDoubt} style={{ flex: 1, justifyContent: 'center' }}>Ask Vex</Button>
            </div>
          </div>
        )}

        {/* Controls bar */}
        {status !== 'done' && (
          <div style={{ padding: '10px 14px', borderTop: `1px solid ${COLORS.border}`, display: 'flex', gap: 10, flexShrink: 0 }}>
            <Button
              variant="ghost" size="sm"
              icon={<Pause size={13} />}
              onClick={() => lesson.setStatus('paused')}
              style={{ flex: '0 0 auto', justifyContent: 'center' }}
            >
              Pause
            </Button>
            <WalkthroughTip id="tip-next-btn" message="Click Next (or press →) to advance to the next lesson step." position="top">
              <Button
                variant="primary" size="sm"
                icon={<StepForward size={13} />}
                onClick={handleNext}
                style={{ flex: 1, justifyContent: 'center' }}
              >
                Next
              </Button>
            </WalkthroughTip>
          </div>
        )}
      </div>

      {/* Floating DoubtButton (Phase 6) */}
      {status === 'active' && (
        <WalkthroughTip id="tip-doubt-btn" message="Confused? Tap this button anytime to ask Vex a question." position="left">
          <DoubtButton
            currentStep={currentStep as { content?: string; type?: string }}
            subject={routeState.subject ?? 'Mathematics'}
            classNum={routeState.classNum ?? 9}
            chapterIndex={routeState.chapterIndex ?? 1}
            language={language as 'en' | 'hi' | 'ta' | 'te'}
          />
        </WalkthroughTip>
      )}

      {/* Note-taking panel */}
      <NotePanel
        open={showNote}
        onClose={() => setShowNote(false)}
        keyPoints={noteKeyPoints}
        stepTitle={(currentStep as unknown as Record<string, unknown>)?.title as string | undefined}
        professorName={professorName}
      />

      {/* NCERT Exercise Help side panel */}
      <ExercisePanel
        open={showExercise}
        onClose={() => setShowExercise(false)}
        subject={routeState.subject ?? subject ?? 'Mathematics'}
        classNum={routeState.classNum ?? 9}
        chapterIndex={routeState.chapterIndex ?? 1}
        language={language}
        professorName={professorName}
      />
    </div>
  )
}
