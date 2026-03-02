/**
 * PDFLesson — PDF-driven lesson mode
 *
 * Flow:
 *  1. Student drops/selects a PDF file or pastes a URL
 *  2. Backend extracts text and splits into topics
 *  3. Professor narrates each topic via TTS (same voice as regular lessons)
 *  4. After each topic, important points are highlighted → NotePanel auto-opens
 *  5. Student confirms notes → moves to next topic
 *  6. After all topics: summary review
 */

import { useState, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { AvatarView } from '../components/avatar/AvatarView'
import { SpeechBubble } from '../components/avatar/SpeechBubble'
import { NotePanel } from '../components/lesson/NotePanel'
import type { KeyPoint } from '../components/lesson/NotePanel'
import { useStudentStore } from '../store/studentStore'
import { useSettingsStore } from '../store/settingsStore'
import { COLORS } from '../../../shared/constants'
import {
  Upload, Link2, ArrowLeft, ChevronRight, ChevronLeft,
  FileText, Loader2, CheckCircle, BookOpen,
} from 'lucide-react'

// ── TTS helper (mirrors Learn.tsx) ──────────────────────────────────────────
async function speakText(text: string, voice: string, speed: number, volume: number) {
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
      await audio.play()
      return
    }
  } catch { /* fallthrough to web speech */ }
  if ('speechSynthesis' in window) {
    const utt = new SpeechSynthesisUtterance(text)
    utt.rate = speed; utt.volume = volume
    window.speechSynthesis.speak(utt)
  }
}

// ── Interfaces ───────────────────────────────────────────────────────────────
type Stage = 'picker' | 'loading' | 'reading' | 'done'

interface PDFTopic {
  title:      string
  page_start: number
  page_end:   number
  content:    string
}

interface TopicExplanation {
  explanation: string
  key_points: KeyPoint[]
}

// ── Component ─────────────────────────────────────────────────────────────────
export function PDFLesson() {
  const navigate = useNavigate()
  const professorName = useStudentStore((s) => s.professorName)
  const language      = useStudentStore((s) => s.language)
  const ttsEnabled    = useSettingsStore((s) => s.ttsEnabled)
  const ttsVoice      = useSettingsStore((s) => s.ttsVoice)
  const ttsSpeed      = useSettingsStore((s) => s.ttsSpeed)
  const ttsVolume     = useSettingsStore((s) => s.ttsVolume)

  const [stage, setStage] = useState<Stage>('picker')
  const [source, setSource] = useState('')    // file path or URL
  const [subject, setSubject] = useState('General')
  const [error, setError] = useState<string | null>(null)

  const [topics, setTopics] = useState<PDFTopic[]>([])
  const [topicIdx, setTopicIdx] = useState(0)
  const [explanations, setExplanations] = useState<Record<number, TopicExplanation>>({})
  const [loadingExplain, setLoadingExplain] = useState(false)

  const [showNote, setShowNote] = useState(false)
  const [notePoints, setNotePoints] = useState<KeyPoint[]>([])

  const [speechText, setSpeechText] = useState('')
  const [speaking, setSpeaking] = useState(false)
  const [gesture, setGesture] = useState<'idle' | 'talking' | 'thinking'>('idle')

  const fileInputRef = useRef<HTMLInputElement>(null)

  // ── Load PDF ─────────────────────────────────────────────────────────────
  const loadPDF = useCallback(async (src: string) => {
    setError(null)
    setStage('loading')
    setSpeechText(`Loading your PDF… I'll explain it topic by topic.`)

    try {
      const result = await window.eduvex.pdfLoad({ source: src, subject })
      if (!result.ok || !result.topics?.length) {
        throw new Error(result.error ?? 'No topics extracted from the PDF.')
      }
      setTopics(result.topics)
      setTopicIdx(0)
      setExplanations({})
      setStage('reading')
      await explainTopic(0, result.topics)
    } catch (err) {
      setError(String(err))
      setStage('picker')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject])

  // ── Explain one topic ────────────────────────────────────────────────────
  const explainTopic = useCallback(async (idx: number, topicList?: PDFTopic[]) => {
    const list = topicList ?? topics
    const topic = list[idx]
    if (!topic) return

    setLoadingExplain(true)
    setGesture('thinking')
    setSpeechText('Let me read and explain this topic for you…')

    try {
      const result = await window.eduvex.pdfExplain({
        topicTitle:    topic.title,
        topicContent:  topic.content,
        subject,
        language,
        professorName,
      })

      if (!result.ok) throw new Error(result.error ?? 'Explanation failed')

      // Cache
      const exp: TopicExplanation = {
        explanation: result.explanation ?? '',
        key_points: (result.key_points as KeyPoint[]) ?? [],
      }
      setExplanations(prev => ({ ...prev, [idx]: exp }))

      // Animate speech bubble
      setSpeechText(exp.explanation)
      setGesture('talking')

      // TTS narration
      if (ttsEnabled && exp.explanation) {
        setSpeaking(true)
        await speakText(exp.explanation, ttsVoice, ttsSpeed, ttsVolume)
        setSpeaking(false)
        setGesture('idle')
      }

      // Trigger note-taking mode if there are key points
      if (exp.key_points.length > 0) {
        setNotePoints(exp.key_points)
        // Small delay so student can read explanation first
        setTimeout(() => setShowNote(true), 1200)
      }
    } catch (err) {
      setSpeechText(`Sorry, I had trouble explaining that topic. ${String(err)}`)
      setGesture('idle')
    } finally {
      setLoadingExplain(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topics, subject, language, professorName, ttsEnabled, ttsVoice, ttsSpeed, ttsVolume])

  // ── Navigation ───────────────────────────────────────────────────────────
  const goNext = useCallback(async () => {
    const next = topicIdx + 1
    if (next >= topics.length) {
      setStage('done')
      setSpeechText(`We've covered all topics from your PDF! Great work reading with me.`)
      setGesture('talking')
      return
    }
    setTopicIdx(next)
    if (!explanations[next]) {
      await explainTopic(next)
    } else {
      const exp = explanations[next]
      setSpeechText(exp.explanation)
      setGesture('talking')
      if (exp.key_points.length > 0) {
        setNotePoints(exp.key_points)
        setTimeout(() => setShowNote(true), 800)
      }
    }
  }, [topicIdx, topics, explanations, explainTopic])

  const goPrev = useCallback(() => {
    if (topicIdx <= 0) return
    const prev = topicIdx - 1
    setTopicIdx(prev)
    const exp = explanations[prev]
    if (exp) {
      setSpeechText(exp.explanation)
      setGesture('talking')
    }
  }, [topicIdx, explanations])

  // ── File picker handler ──────────────────────────────────────────────────
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const path = (file as File & { path?: string }).path ?? file.name
    setSource(path)
    loadPDF(path)
  }

  const currentTopic = topics[topicIdx]
  const currentExp   = explanations[topicIdx]
  const progress     = topics.length > 0 ? Math.round(((topicIdx + 1) / topics.length) * 100) : 0

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', background: '#0A0A0F', color: COLORS.textPrimary }}>
      {/* Header */}
      <div style={{ padding: '14px 20px', borderBottom: `1px solid ${COLORS.border}`, display: 'flex', alignItems: 'center', gap: 12 }}>
        <button
          onClick={() => navigate('/dashboard')}
          style={{ border: 'none', background: 'transparent', color: COLORS.textSecondary, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, fontSize: 13 }}
        >
          <ArrowLeft size={14} /> Dashboard
        </button>
        <FileText size={16} style={{ color: '#6C63FF', marginLeft: 8 }} />
        <span style={{ fontSize: 14, fontWeight: 600, color: COLORS.textPrimary }}>PDF Lesson</span>
        {topics.length > 0 && stage === 'reading' && (
          <>
            <span style={{ marginLeft: 'auto', fontSize: 12, color: COLORS.textSecondary }}>
              Topic {topicIdx + 1} / {topics.length}
            </span>
            <div style={{ width: 120, height: 4, borderRadius: 2, background: 'rgba(255,255,255,0.08)' }}>
              <div style={{ width: `${progress}%`, height: '100%', borderRadius: 2, background: '#6C63FF', transition: 'width 0.4s' }} />
            </div>
          </>
        )}
      </div>

      {/* Body */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        {/* Left: Avatar + speech */}
        <div style={{ width: 300, borderRight: `1px solid ${COLORS.border}`, display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '20px 16px', gap: 14, flexShrink: 0 }}>
          <AvatarView gesture={gesture} speaking={speaking} style={{ width: '100%', height: 240, borderRadius: 12 }} />
          {speechText && (
            <SpeechBubble text={speechText} speaking={speaking} visible={true} />
          )}
          {loadingExplain && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#8080A8', fontSize: 12 }}>
              <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} />
              Generating explanation…
            </div>
          )}
        </div>

        {/* Right: Content */}
        <div style={{ flex: 1, overflowY: 'auto', padding: 24 }}>
          <AnimatePresence mode="wait">
            {/* ── Picker stage ── */}
            {stage === 'picker' && (
              <motion.div key="picker" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 8 }}>📄 Load a PDF</h2>
                <p style={{ color: COLORS.textSecondary, marginBottom: 24, fontSize: 14, lineHeight: 1.7 }}>
                  {professorName} will read your PDF, explain each topic, and highlight important points for your notes.
                </p>

                {/* Subject selector */}
                <div style={{ marginBottom: 20 }}>
                  <label style={{ fontSize: 12, color: COLORS.textSecondary, display: 'block', marginBottom: 6 }}>Subject (optional)</label>
                  <input
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="e.g. Physics, History, Chemistry"
                    style={{ padding: '8px 12px', borderRadius: 8, background: 'rgba(255,255,255,0.06)', border: `1px solid ${COLORS.border}`, color: COLORS.textPrimary, fontSize: 13, outline: 'none', width: 240 }}
                  />
                </div>

                {/* Drop zone */}
                <div
                  onClick={() => fileInputRef.current?.click()}
                  style={{
                    border: '2px dashed rgba(108,99,255,0.4)', borderRadius: 16,
                    padding: '48px 32px', textAlign: 'center', cursor: 'pointer',
                    background: 'rgba(108,99,255,0.04)', marginBottom: 16,
                    transition: 'background 0.2s',
                  }}
                  onMouseEnter={e => (e.currentTarget.style.background = 'rgba(108,99,255,0.08)')}
                  onMouseLeave={e => (e.currentTarget.style.background = 'rgba(108,99,255,0.04)')}
                >
                  <Upload size={32} style={{ color: '#6C63FF', marginBottom: 12 }} />
                  <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 6 }}>Click to select a PDF file</div>
                  <div style={{ fontSize: 12, color: COLORS.textSecondary }}>Supported: PDF files up to 50MB</div>
                </div>
                <input ref={fileInputRef} type="file" accept=".pdf" onChange={handleFileSelect} style={{ display: 'none' }} />

                {/* URL input */}
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <Link2 size={14} style={{ color: COLORS.textSecondary, flexShrink: 0 }} />
                  <input
                    value={source}
                    onChange={(e) => setSource(e.target.value)}
                    placeholder="Or paste a PDF URL…"
                    style={{ flex: 1, padding: '8px 12px', borderRadius: 8, background: 'rgba(255,255,255,0.06)', border: `1px solid ${COLORS.border}`, color: COLORS.textPrimary, fontSize: 13, outline: 'none' }}
                    onKeyDown={(e) => { if (e.key === 'Enter' && source) loadPDF(source) }}
                  />
                  <button
                    onClick={() => source && loadPDF(source)}
                    disabled={!source}
                    style={{ padding: '8px 18px', borderRadius: 8, border: 'none', background: source ? '#6C63FF' : 'rgba(255,255,255,0.06)', color: source ? '#fff' : '#8080A8', cursor: source ? 'pointer' : 'not-allowed', fontSize: 13, fontWeight: 600 }}
                  >
                    Load
                  </button>
                </div>

                {error && (
                  <div style={{ marginTop: 16, padding: '10px 14px', borderRadius: 8, background: 'rgba(255,60,60,0.1)', border: '1px solid rgba(255,60,60,0.3)', color: '#FF9090', fontSize: 13 }}>
                    ⚠️ {error}
                  </div>
                )}
              </motion.div>
            )}

            {/* ── Loading stage ── */}
            {stage === 'loading' && (
              <motion.div key="loading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '50vh', gap: 20 }}>
                <Loader2 size={40} style={{ color: '#6C63FF', animation: 'spin 1s linear infinite' }} />
                <div style={{ fontSize: 16, fontWeight: 600 }}>Analysing your PDF…</div>
                <div style={{ fontSize: 13, color: COLORS.textSecondary }}>Extracting topics and preparing explanations</div>
              </motion.div>
            )}

            {/* ── Reading stage ── */}
            {stage === 'reading' && currentTopic && (
              <motion.div key={`topic-${topicIdx}`} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
                {/* Topic title */}
                <div style={{ marginBottom: 16 }}>
                  <span style={{ fontSize: 11, color: '#6C63FF', fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1 }}>
                    Topic {topicIdx + 1} of {topics.length} · Pages {currentTopic.page_start}–{currentTopic.page_end}
                  </span>
                  <h2 style={{ fontSize: 20, fontWeight: 700, marginTop: 6, color: COLORS.textPrimary }}>
                    {currentTopic.title}
                  </h2>
                </div>

                {/* Explanation card */}
                {currentExp ? (
                  <div style={{ padding: 20, borderRadius: 14, background: 'rgba(255,255,255,0.03)', border: `1px solid ${COLORS.border}`, fontSize: 14, lineHeight: 1.8, color: COLORS.textPrimary, marginBottom: 16, whiteSpace: 'pre-wrap' }}>
                    {currentExp.explanation}
                  </div>
                ) : (
                  <div style={{ padding: 20, borderRadius: 14, background: 'rgba(108,99,255,0.05)', border: '1px solid rgba(108,99,255,0.15)', display: 'flex', alignItems: 'center', gap: 12, color: COLORS.textSecondary, marginBottom: 16 }}>
                    <Loader2 size={16} style={{ animation: 'spin 1s linear infinite', flexShrink: 0 }} />
                    <span style={{ fontSize: 13 }}>{professorName} is reading this topic…</span>
                  </div>
                )}

                {/* Raw content preview (collapsible) */}
                <details style={{ marginBottom: 20 }}>
                  <summary style={{ fontSize: 12, color: COLORS.textSecondary, cursor: 'pointer', userSelect: 'none' }}>
                    <BookOpen size={12} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                    View raw PDF text for this topic
                  </summary>
                  <div style={{ marginTop: 8, padding: '12px 16px', borderRadius: 10, background: 'rgba(255,255,255,0.03)', fontSize: 12, color: '#8080A8', lineHeight: 1.7, maxHeight: 200, overflowY: 'auto', whiteSpace: 'pre-wrap' }}>
                    {currentTopic.content}
                  </div>
                </details>

                {/* Navigation */}
                <div style={{ display: 'flex', gap: 12 }}>
                  <button
                    onClick={goPrev}
                    disabled={topicIdx === 0}
                    style={{ flex: 1, padding: '12px 0', borderRadius: 10, border: `1px solid ${COLORS.border}`, background: 'transparent', color: topicIdx === 0 ? '#8080A8' : COLORS.textPrimary, cursor: topicIdx === 0 ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontSize: 14, fontWeight: 500 }}
                  >
                    <ChevronLeft size={16} /> Previous
                  </button>
                  <button
                    onClick={goNext}
                    disabled={loadingExplain}
                    style={{ flex: 2, padding: '12px 0', borderRadius: 10, border: 'none', background: loadingExplain ? 'rgba(108,99,255,0.3)' : '#6C63FF', color: '#fff', cursor: loadingExplain ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontSize: 14, fontWeight: 600 }}
                  >
                    {loadingExplain ? <Loader2 size={15} style={{ animation: 'spin 1s linear infinite' }} /> : <ChevronRight size={15} />}
                    {topicIdx < topics.length - 1 ? 'Next Topic' : 'Finish'}
                  </button>
                </div>
              </motion.div>
            )}

            {/* ── Done stage ── */}
            {stage === 'done' && (
              <motion.div key="done" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }}
                style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '50vh', gap: 20, textAlign: 'center' }}>
                <CheckCircle size={56} style={{ color: '#22C77A' }} />
                <h2 style={{ fontSize: 22, fontWeight: 700 }}>All Topics Covered!</h2>
                <p style={{ color: COLORS.textSecondary, maxWidth: 380, lineHeight: 1.7, fontSize: 14 }}>
                  You've finished reading the PDF with {professorName}. Great work taking notes on all the important points!
                </p>
                <div style={{ display: 'flex', gap: 12 }}>
                  <button
                    onClick={() => { setStage('picker'); setTopics([]); setSource('') }}
                    style={{ padding: '10px 20px', borderRadius: 10, border: `1px solid ${COLORS.border}`, background: 'transparent', color: COLORS.textPrimary, cursor: 'pointer', fontSize: 14, fontWeight: 500 }}
                  >
                    Load Another PDF
                  </button>
                  <button
                    onClick={() => navigate('/dashboard')}
                    style={{ padding: '10px 20px', borderRadius: 10, border: 'none', background: '#6C63FF', color: '#fff', cursor: 'pointer', fontSize: 14, fontWeight: 600 }}
                  >
                    Back to Dashboard
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Note Panel */}
      <NotePanel
        open={showNote}
        onClose={() => setShowNote(false)}
        keyPoints={notePoints}
        stepTitle={currentTopic?.title}
        professorName={professorName}
      />

      <style>{`
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
      `}</style>
    </div>
  )
}
