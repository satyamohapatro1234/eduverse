/**
 * ExercisePanel — NCERT Exercise Help with Socratic teaching.
 *
 * The professor never directly gives the answer. Instead:
 *   Level 0 (Ask)  → guiding "why/what/how" question
 *   Level 1 (Hint) → partial steps / sub-hints
 *   Level 2 (Show) → full step-by-step answer
 *
 * Opens as a slide-in side panel anchored to the right edge of Learn.
 */
import { useState, useRef, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, Send, ChevronRight, Eye, Lightbulb, BookOpen, Loader2 } from 'lucide-react'
import { Button } from '../ui/Button'

interface Message {
  role: 'student' | 'professor'
  text: string
  hintLevel?: number
  keyPoint?: string
}

interface ExercisePanelProps {
  open:          boolean
  onClose:       () => void
  subject:       string
  classNum:      number
  chapterIndex:  number
  language?:     string
  professorName: string
}

const HINT_LABELS = ['Ask', 'Hint', 'Answer'] as const
const HINT_ICONS  = [ChevronRight, Lightbulb, Eye]

export function ExercisePanel({
  open,
  onClose,
  subject,
  classNum,
  chapterIndex,
  language = 'en',
  professorName,
}: ExercisePanelProps) {
  const [question,   setQuestion]   = useState('')
  const [submitted,  setSubmitted]  = useState(false)
  const [messages,   setMessages]   = useState<Message[]>([])
  const [loading,    setLoading]    = useState(false)
  const [hintLevel,  setHintLevel]  = useState(0)
  const [studentAttempt, setStudentAttempt] = useState('')
  const endRef = useRef<HTMLDivElement>(null)

  // Build IPC history from messages
  const buildHistory = () =>
    messages.map((m) => ({
      role:    m.role === 'professor' ? 'assistant' : 'user',
      content: m.text,
    }))

  const askProfessor = useCallback(async (level: number, studentText = '') => {
    if (!question.trim()) return
    setLoading(true)

    const entry: Message = { role: 'student', text: studentText || '(asking for help)', hintLevel: level }
    const newMessages = studentText ? [...messages, entry] : messages

    try {
      const res = await window.eduvex.solveExercise({
        question,
        subject,
        classNum,
        hintLevel:     level,
        studentAnswer: studentText,
        history:       buildHistory(),
        chapterIndex,
        language,
        professorName,
      })
      if (res.ok && res.response) {
        setMessages([
          ...newMessages,
          { role: 'professor', text: res.response, hintLevel: level, keyPoint: res.key_point ?? undefined },
        ])
        // Escalate hint level for next ask (cap at 2)
        if (level >= hintLevel) setHintLevel(Math.min(level + 1, 2))
      }
    } catch (err) {
      setMessages([...newMessages, { role: 'professor', text: `Error: ${String(err)}`, hintLevel: level }])
    } finally {
      setLoading(false)
    }
  }, [question, messages, hintLevel, subject, classNum, chapterIndex, language, professorName]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleSubmitQuestion = () => {
    if (!question.trim()) return
    setSubmitted(true)
    setMessages([])
    setHintLevel(0)
    // Trigger first Socratic nudge automatically
    askProfessor(0, '')
  }

  const handleStudentAttempt = () => {
    if (!studentAttempt.trim()) return
    const text = studentAttempt.trim()
    setStudentAttempt('')
    askProfessor(hintLevel, text)
  }

  const resetExercise = () => {
    setQuestion('')
    setSubmitted(false)
    setMessages([])
    setHintLevel(0)
    setStudentAttempt('')
  }

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ x: '100%', opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: '100%', opacity: 0 }}
          transition={{ type: 'spring', stiffness: 320, damping: 32 }}
          style={{
            position: 'absolute', top: 0, right: 0, bottom: 0,
            width: 380, zIndex: 40,
            background: '#0E0E18',
            borderLeft: '1px solid rgba(108,99,255,0.25)',
            display: 'flex', flexDirection: 'column',
            boxShadow: '-8px 0 32px rgba(0,0,0,0.5)',
          }}
        >
          {/* Header */}
          <div style={{
            padding: '12px 16px',
            borderBottom: '1px solid rgba(108,99,255,0.15)',
            display: 'flex', alignItems: 'center', gap: 10,
            background: 'rgba(108,99,255,0.06)',
          }}>
            <BookOpen size={16} color="#6C63FF" />
            <span style={{ flex: 1, fontSize: 14, fontWeight: 600, color: '#E0E0FF' }}>
              Exercise Help · {professorName}
            </span>
            <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer',
              color: '#6060A0', padding: 4, lineHeight: 0 }}>
              <X size={15} />
            </button>
          </div>

          {/* Question input OR chat */}
          {!submitted ? (
            <div style={{ padding: 16, flex: 1, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <p style={{ fontSize: 13, color: '#8080A8', lineHeight: 1.6 }}>
                Paste your NCERT exercise question. {professorName} will guide you to the answer
                step-by-step — without just telling you!
              </p>
              <textarea
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="e.g. Calculate the force required to accelerate a 5 kg object at 2 m/s²..."
                rows={5}
                style={{
                  resize: 'none', width: '100%', padding: '10px 12px',
                  borderRadius: 10, border: '1px solid #2A2A40',
                  background: '#12121A', color: '#F0F0FF', fontSize: 13,
                  outline: 'none', lineHeight: 1.6, boxSizing: 'border-box',
                }}
                onFocus={(e) => (e.target.style.borderColor = '#6C63FF')}
                onBlur={(e)  => (e.target.style.borderColor = '#2A2A40')}
              />
              <Button
                variant="primary" size="sm"
                onClick={handleSubmitQuestion}
                disabled={!question.trim()}
                icon={<ChevronRight size={14} />}
                style={{ justifyContent: 'center' }}
              >
                Get help from {professorName}
              </Button>
              <div style={{ fontSize: 11, color: '#404060', lineHeight: 1.5, textAlign: 'center' }}>
                💡 {professorName} will ask guiding questions first.
                You can request hints or the full answer if you're really stuck.
              </div>
            </div>
          ) : (
            <>
              {/* Chat area */}
              <div style={{ flex: 1, overflowY: 'auto', padding: '12px 14px', display: 'flex',
                flexDirection: 'column', gap: 10 }}>

                {/* Question header */}
                <div style={{ padding: '8px 12px', borderRadius: 8, background: 'rgba(108,99,255,0.08)',
                  border: '1px solid rgba(108,99,255,0.2)', fontSize: 12, color: '#A0A0C0', lineHeight: 1.5 }}>
                  <span style={{ color: '#6C63FF', fontWeight: 700, fontSize: 10,
                    textTransform: 'uppercase', letterSpacing: '0.05em' }}>Exercise</span>
                  <br />{question.slice(0, 200)}{question.length > 200 ? '…' : ''}
                  <button onClick={resetExercise} style={{ display: 'block', marginTop: 6, background: 'none',
                    border: 'none', color: '#6060A0', fontSize: 11, cursor: 'pointer', padding: 0 }}>
                    ↩ New exercise
                  </button>
                </div>

                {/* Messages */}
                {messages.map((msg, i) => (
                  <motion.div key={i}
                    initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
                    style={{
                      alignSelf: msg.role === 'professor' ? 'flex-start' : 'flex-end',
                      maxWidth: '90%',
                    }}
                  >
                    {msg.role === 'professor' && (
                      <div style={{ fontSize: 10, color: '#6C63FF', fontWeight: 700,
                        textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 3 }}>
                        {professorName} · {msg.hintLevel === 0 ? 'Question' : msg.hintLevel === 1 ? 'Hint' : 'Solution'}
                      </div>
                    )}
                    <div style={{
                      padding: '9px 13px', borderRadius: msg.role === 'professor' ? '4px 12px 12px 12px' : '12px 4px 12px 12px',
                      background: msg.role === 'professor' ? '#12121A' : 'rgba(108,99,255,0.14)',
                      border: `1px solid ${msg.role === 'professor' ? '#1E1E30' : 'rgba(108,99,255,0.28)'}`,
                      fontSize: 13, color: '#E0E0FF', lineHeight: 1.65, whiteSpace: 'pre-wrap',
                    }}>
                      {msg.text}
                    </div>
                    {/* Key point callout */}
                    {msg.keyPoint && (
                      <div style={{ marginTop: 6, padding: '6px 10px', borderRadius: 6,
                        background: 'rgba(34,211,160,0.08)', border: '1px solid rgba(34,211,160,0.25)',
                        fontSize: 11, color: '#22D3A0' }}>
                        🔑 {msg.keyPoint}
                      </div>
                    )}
                  </motion.div>
                ))}

                {loading && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6,
                    color: '#6060A0', fontSize: 12 }}>
                    <Loader2 size={12} style={{ animation: 'spin 1s linear infinite' }} />
                    {professorName} is thinking…
                  </div>
                )}
                <div ref={endRef} />
              </div>

              {/* Action bar */}
              <div style={{ padding: '10px 14px', borderTop: '1px solid rgba(108,99,255,0.1)',
                display: 'flex', flexDirection: 'column', gap: 8, background: '#0A0A12' }}>

                {/* Type your attempt */}
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    type="text"
                    value={studentAttempt}
                    onChange={(e) => setStudentAttempt(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleStudentAttempt()}
                    placeholder="Type your attempt or answer…"
                    style={{
                      flex: 1, padding: '7px 10px', borderRadius: 8,
                      border: '1px solid #2A2A40', background: '#12121A',
                      color: '#F0F0FF', fontSize: 12, outline: 'none',
                    }}
                    onFocus={(e) => (e.target.style.borderColor = '#6C63FF')}
                    onBlur={(e)  => (e.target.style.borderColor = '#2A2A40')}
                  />
                  <button
                    onClick={handleStudentAttempt}
                    disabled={!studentAttempt.trim() || loading}
                    style={{
                      padding: '0 12px', borderRadius: 8, border: 'none',
                      background: '#6C63FF', color: '#FFF', cursor: 'pointer',
                      opacity: studentAttempt.trim() ? 1 : 0.4, lineHeight: 0,
                    }}
                  >
                    <Send size={13} />
                  </button>
                </div>

                {/* Hint level buttons */}
                <div style={{ display: 'flex', gap: 6 }}>
                  {([0, 1, 2] as const).map((level) => {
                    const Icon = HINT_ICONS[level]
                    const active = level <= hintLevel
                    return (
                      <button
                        key={level}
                        onClick={() => askProfessor(level, '')}
                        disabled={loading || level > hintLevel + 1}
                        style={{
                          flex: 1, padding: '6px 4px', borderRadius: 7,
                          border: `1px solid ${active ? 'rgba(108,99,255,0.4)' : '#2A2A40'}`,
                          background: active ? 'rgba(108,99,255,0.1)' : 'transparent',
                          color: active ? '#A09BFF' : '#404060',
                          fontSize: 11, cursor: level <= hintLevel + 1 ? 'pointer' : 'not-allowed',
                          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4,
                          opacity: level > hintLevel + 1 ? 0.35 : 1,
                        }}
                      >
                        <Icon size={11} />
                        {HINT_LABELS[level]}
                      </button>
                    )
                  })}
                </div>
              </div>
            </>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
