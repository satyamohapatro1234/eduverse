/**
 * DoubtButton — Phase 6 + Voice Upgrade
 * Pulsing floating button that opens the doubt panel.
 * Now supports voice input (Web Speech API) for hands-free doubt submission.
 * Language-aware: en / hi / ta / te — matches student's language preference.
 */
import { useState, useCallback, useEffect } from 'react'
import { HelpCircle, X, Send, Loader2, Mic, MicOff, Hand } from 'lucide-react'
import { useLessonStore } from '../../store/lessonStore'
import { useSpeechInput } from '../../hooks/useSpeechInput'

interface DoubtButtonProps {
  currentStep?: { content?: string; type?: string }
  subject:      string
  classNum:     number
  chapterIndex: number
  language?:    'en' | 'hi' | 'ta' | 'te'
  onFreeze?:    () => void
  onThaw?:      () => void
}

export function DoubtButton({
  currentStep = {},
  subject,
  classNum,
  chapterIndex,
  language = 'en',
  onFreeze,
  onThaw,
}: DoubtButtonProps) {
  const [open,       setOpen]       = useState(false)
  const [text,       setText]       = useState('')
  const [loading,    setLoading]    = useState(false)
  const [response,   setResponse]   = useState<string | null>(null)
  const [attempt,    setAttempt]    = useState(0)
  const [label,      setLabel]      = useState<string | null>(null)
  const [doubtType,  setDoubtType]  = useState<string | null>(null)

  const freezeLesson = useLessonStore((s) => s.freezeLesson)
  const thawLesson   = useLessonStore((s) => s.thawLesson)

  // Voice input
  const speech = useSpeechInput(language)

  // When voice recognition produces a final transcript, move it into text box
  useEffect(() => {
    if (speech.transcript) {
      setText(speech.transcript)
    }
  }, [speech.transcript])

  // Show interim partial text in the textarea while still speaking
  const displayText = speech.listening && speech.interim
    ? speech.interim
    : text

  const openPanel = useCallback(() => {
    setOpen(true)
    freezeLesson()
    onFreeze?.()
  }, [freezeLesson, onFreeze])

  const closePanel = useCallback(() => {
    setOpen(false)
    setResponse(null)
    setText('')
    thawLesson()
    onThaw?.()
  }, [thawLesson, onThaw])

  const submit = useCallback(async () => {
    if (!text.trim()) return
    setLoading(true)
    setResponse(null)
    try {
      const res = await window.eduvex.resolveDoubt({
        question:     text.trim(),
        currentStep:  currentStep as Record<string, unknown>,
        subject,
        classNum,
        chapterIndex,
        attempt,
      })
      if (res?.ok !== false) {
        setResponse(res?.response ?? 'No response received')
        setLabel(res?.label ?? null)
        setDoubtType(res?.doubt_type ?? null)
        setAttempt(res?.next_attempt ?? attempt + 1)
      } else {
        setResponse(res?.error ?? 'Failed to resolve doubt')
      }
    } catch (err) {
      setResponse(String(err))
    } finally {
      setLoading(false)
    }
  }, [text, currentStep, subject, classNum, chapterIndex, attempt])

  const DOUBT_TYPE_LABELS: Record<string, string> = {
    A: 'Conceptual', B: 'Step Zoom', C: 'Example',
    D: 'Prerequisite', E: 'Curiosity', F: 'Debate',
  }

  return (
    <>
      {/* Floating buttons — hand-raise + mic */}
      {!open && (
        <div style={{ position: 'fixed', bottom: 28, right: 28, display: 'flex', flexDirection: 'column', gap: 10, zIndex: 1000 }}>
          {/* Mic quick-raise (voice doubt without opening panel) */}
          {speech.supported && (
            <button
              onClick={() => {
                openPanel()
                setTimeout(() => speech.start(), 200)   // slight delay so panel renders first
              }}
              title="Raise hand & speak your doubt"
              style={{
                width: 44, height: 44, borderRadius: '50%', border: 'none',
                cursor: 'pointer', background: 'rgba(60,180,255,0.9)', color: '#fff',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                boxShadow: '0 4px 16px rgba(60,180,255,0.4)',
              }}
            >
              <Hand size={18} />
            </button>
          )}
          {/* Standard text doubt button */}
          <button
            onClick={openPanel}
            title="Ask a doubt (text)"
            style={{
              width: 52, height: 52, borderRadius: '50%', border: 'none',
              cursor: 'pointer', background: 'rgba(255, 60, 60, 0.9)', color: '#fff',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: '0 0 0 0 rgba(255,60,60,0.7)',
              animation: 'doubtPulse 2s infinite',
            }}
          >
            <HelpCircle size={22} />
          </button>
        </div>
      )}

      {/* Doubt panel overlay */}
      {open && (
        <div
          style={{
            position: 'fixed',
            bottom: 20,
            right: 20,
            width: 380,
            maxHeight: '75vh',
            borderRadius: 16,
            background: '#12121E',
            border: '1px solid rgba(255,60,60,0.35)',
            boxShadow: '0 8px 40px rgba(0,0,0,0.6)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            zIndex: 1000,
          }}
        >
          {/* Panel header */}
          <div style={{ padding: '12px 16px', borderBottom: '1px solid rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <HelpCircle size={16} style={{ color: '#FF6060' }} />
            <span style={{ fontSize: 13, fontWeight: 600, color: '#FF9090', flex: 1 }}>
              {speech.listening ? '🎙 Listening…' : 'Ask a Doubt'}
            </span>
            {doubtType && (
              <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 10, background: 'rgba(255,96,96,0.15)', color: '#FF9090' }}>
                {DOUBT_TYPE_LABELS[doubtType] ?? doubtType}
              </span>
            )}
            {label && (
              <span style={{ fontSize: 11, color: '#8080A8' }}>via {label}</span>
            )}
            <button onClick={closePanel} style={{ border: 'none', background: 'transparent', color: '#8080A8', cursor: 'pointer', padding: 4 }}>
              <X size={14} />
            </button>
          </div>

          {/* Listening indicator bar */}
          {speech.listening && (
            <div style={{
              padding: '6px 16px', background: 'rgba(60,180,255,0.08)',
              borderBottom: '1px solid rgba(60,180,255,0.15)',
              fontSize: 12, color: '#60C8FF', display: 'flex', alignItems: 'center', gap: 6,
            }}>
              <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: '#60C8FF', animation: 'micPulse 1s infinite' }} />
              {speech.interim || 'Speak your doubt…'}
            </div>
          )}

          {/* Response area */}
          {response && (
            <div style={{
              padding: '12px 16px', overflowY: 'auto', flex: 1, fontSize: 13,
              color: '#E0E0F0', lineHeight: 1.7, whiteSpace: 'pre-wrap',
              borderBottom: '1px solid rgba(255,255,255,0.06)',
            }}>
              {response}
            </div>
          )}

          {/* Input area */}
          <div style={{ padding: 12, display: 'flex', gap: 8 }}>
            <textarea
              value={displayText}
              onChange={(e) => { if (!speech.listening) setText(e.target.value) }}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit() } }}
              placeholder={speech.listening ? 'Listening… speak your doubt' : 'Type your doubt here…'}
              rows={2}
              style={{
                flex: 1, resize: 'none', padding: '8px 10px', borderRadius: 8,
                background: speech.listening
                  ? 'rgba(60,180,255,0.08)'
                  : 'rgba(255,255,255,0.06)',
                border: speech.listening
                  ? '1px solid rgba(60,180,255,0.3)'
                  : '1px solid rgba(255,255,255,0.1)',
                color: '#F0F0FF', fontSize: 13, outline: 'none',
              }}
            />
            {/* Mic toggle button */}
            {speech.supported && (
              <button
                onClick={() => speech.listening ? speech.stop() : speech.start()}
                title={speech.listening ? 'Stop recording' : 'Speak your doubt'}
                style={{
                  padding: '0 12px', borderRadius: 8, border: 'none',
                  background: speech.listening
                    ? 'rgba(60,180,255,0.85)'
                    : 'rgba(60,180,255,0.2)',
                  color: '#fff', cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  transition: 'background 0.2s',
                }}
              >
                {speech.listening ? <MicOff size={16} /> : <Mic size={16} />}
              </button>
            )}
            {/* Submit button */}
            <button
              onClick={submit}
              disabled={loading || !text.trim()}
              style={{
                padding: '0 14px', borderRadius: 8, border: 'none',
                background: loading ? 'rgba(255,96,96,0.2)' : 'rgba(255,60,60,0.85)',
                color: '#fff', cursor: loading ? 'not-allowed' : 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}
            >
              {loading ? <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} /> : <Send size={16} />}
            </button>
          </div>

          {attempt > 0 && (
            <div style={{ padding: '0 16px 10px', fontSize: 11, color: '#8080A8' }}>
              Attempt {attempt}/4 — {attempt >= 4 ? 'escalating to cloud' : 'trying different approach'}
            </div>
          )}
        </div>
      )}

      {/* Keyframe injection */}
      <style>{`
        @keyframes doubtPulse {
          0%   { box-shadow: 0 0 0 0 rgba(255,60,60,0.7); }
          70%  { box-shadow: 0 0 0 14px rgba(255,60,60,0); }
          100% { box-shadow: 0 0 0 0 rgba(255,60,60,0); }
        }
        @keyframes micPulse {
          0%, 100% { opacity: 1; } 50% { opacity: 0.3; }
        }
        @keyframes spin {
          from { transform: rotate(0deg); } to { transform: rotate(360deg); }
        }
      `}</style>
    </>
  )
}
