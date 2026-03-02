/**
 * NotePanel — Note-taking mode overlay
 *
 * When the professor highlights important points, this panel slides in from the
 * right, lists the key points, gives the student a notepad, and waits for them
 * to confirm they've made notes before continuing the lesson.
 *
 * Triggered by:
 *   1. Director agent generating a step with type === 'note_break'
 *   2. Regex pattern detection in step content ("note this", "important:", etc.)
 *   3. Manual "📝 Notes" button press in the Learn toolbar
 */

import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { PenLine, CheckCheck, X, Star, Lightbulb } from 'lucide-react'

export interface KeyPoint {
  text: string
  type: 'important' | 'definition' | 'formula' | 'tip'
}

interface NotePanelProps {
  open:       boolean
  onClose:    () => void      // called when "Done, continue" pressed
  keyPoints:  KeyPoint[]      // points to note — extracted from lesson step
  stepTitle?: string          // title of the current step/topic
  professorName?: string
}

const TYPE_COLOR: Record<KeyPoint['type'], string> = {
  important:  'rgba(255,200,60,0.15)',
  definition: 'rgba(100,200,255,0.12)',
  formula:    'rgba(140,100,255,0.12)',
  tip:        'rgba(60,220,140,0.12)',
}

const TYPE_ICON: Record<KeyPoint['type'], string> = {
  important:  '⭐',
  definition: '📖',
  formula:    '🔢',
  tip:        '💡',
}

const TYPE_BORDER: Record<KeyPoint['type'], string> = {
  important:  'rgba(255,200,60,0.35)',
  definition: 'rgba(100,200,255,0.3)',
  formula:    'rgba(140,100,255,0.3)',
  tip:        'rgba(60,220,140,0.3)',
}

export function NotePanel({
  open,
  onClose,
  keyPoints,
  stepTitle,
  professorName = 'Vex',
}: NotePanelProps) {
  const [note, setNote] = useState('')
  const [confirmed, setConfirmed] = useState(false)

  const handleDone = () => {
    setConfirmed(true)
    // small pause so student can see the tick, then resume
    setTimeout(() => {
      setNote('')
      setConfirmed(false)
      onClose()
    }, 800)
  }

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* Backdrop dimmer */}
          <motion.div
            key="note-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{
              position: 'fixed', inset: 0,
              background: 'rgba(5,5,15,0.65)',
              zIndex: 1200,
              backdropFilter: 'blur(2px)',
            }}
          />

          {/* Slide-in Panel */}
          <motion.div
            key="note-panel"
            initial={{ x: 420, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 420, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 280, damping: 30 }}
            style={{
              position: 'fixed',
              top: 0,
              right: 0,
              width: 400,
              height: '100vh',
              background: '#0E0E1A',
              borderLeft: '1px solid rgba(255,200,60,0.25)',
              display: 'flex',
              flexDirection: 'column',
              zIndex: 1300,
              overflow: 'hidden',
            }}
          >
            {/* Header */}
            <div style={{
              padding: '18px 20px 14px',
              borderBottom: '1px solid rgba(255,255,255,0.07)',
              background: 'linear-gradient(135deg,rgba(255,200,60,0.08),transparent)',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{
                  width: 36, height: 36, borderRadius: 10,
                  background: 'rgba(255,200,60,0.15)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  border: '1px solid rgba(255,200,60,0.3)',
                }}>
                  <PenLine size={18} style={{ color: '#FFC83C' }} />
                </div>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#FFC83C' }}>
                    📝 Make Notes
                  </div>
                  <div style={{ fontSize: 11, color: '#8080A8', marginTop: 1 }}>
                    {professorName} is waiting for you to note these points
                  </div>
                </div>
                <button
                  onClick={onClose}
                  title="Skip notes, continue"
                  style={{ marginLeft: 'auto', border: 'none', background: 'transparent', color: '#8080A8', cursor: 'pointer', padding: 4 }}
                >
                  <X size={14} />
                </button>
              </div>

              {stepTitle && (
                <div style={{
                  marginTop: 10, padding: '6px 10px', borderRadius: 8,
                  background: 'rgba(255,255,255,0.04)', fontSize: 12, color: '#C0C0D8',
                }}>
                  Topic: <strong>{stepTitle}</strong>
                </div>
              )}
            </div>

            {/* Key points to note */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '14px 16px' }}>
              {keyPoints.length > 0 ? (
                <>
                  <div style={{ fontSize: 11, fontWeight: 600, color: '#8080A8', marginBottom: 10, letterSpacing: 1, textTransform: 'uppercase' }}>
                    Important Points
                  </div>
                  {keyPoints.map((kp, i) => (
                    <div
                      key={i}
                      style={{
                        marginBottom: 10, padding: '10px 14px', borderRadius: 10,
                        background: TYPE_COLOR[kp.type],
                        border: `1px solid ${TYPE_BORDER[kp.type]}`,
                        display: 'flex', gap: 10, alignItems: 'flex-start',
                      }}
                    >
                      <span style={{ fontSize: 15, flexShrink: 0, marginTop: 1 }}>
                        {TYPE_ICON[kp.type]}
                      </span>
                      <span style={{ fontSize: 13, color: '#E0E0F0', lineHeight: 1.6 }}>
                        {kp.text}
                      </span>
                    </div>
                  ))}
                </>
              ) : (
                <div style={{ color: '#8080A8', fontSize: 13, padding: '12px 0' }}>
                  <Lightbulb size={16} style={{ marginRight: 6, verticalAlign: 'middle' }} />
                  Note down anything you find important from this topic.
                </div>
              )}

              {/* Student notepad */}
              <div style={{ marginTop: 16 }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: '#8080A8', marginBottom: 8, letterSpacing: 1, textTransform: 'uppercase' }}>
                  Your Notes
                </div>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Write your notes here…"
                  rows={6}
                  style={{
                    width: '100%', boxSizing: 'border-box',
                    resize: 'vertical', padding: '10px 12px',
                    borderRadius: 10, background: 'rgba(255,255,255,0.05)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    color: '#F0F0FF', fontSize: 13, lineHeight: 1.6,
                    outline: 'none', fontFamily: 'inherit',
                  }}
                />
              </div>
            </div>

            {/* Footer — continue button */}
            <div style={{ padding: 16, borderTop: '1px solid rgba(255,255,255,0.06)' }}>
              <button
                onClick={handleDone}
                style={{
                  width: '100%', padding: '12px 0', borderRadius: 10,
                  border: 'none', cursor: 'pointer', fontSize: 14, fontWeight: 600,
                  background: confirmed
                    ? 'rgba(60,220,140,0.85)'
                    : 'linear-gradient(135deg,#FFC83C,#FF8C00)',
                  color: '#0A0A0F',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                  transition: 'background 0.3s',
                }}
              >
                {confirmed ? (
                  <><CheckCheck size={16} /> Notes saved! Continuing…</>
                ) : (
                  <><Star size={16} /> Done, Continue Lesson</>
                )}
              </button>
              <p style={{ textAlign: 'center', fontSize: 11, color: '#606080', marginTop: 8 }}>
                Or close × to skip without saving
              </p>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}

// ── Utility: extract key points from a lesson step's content ────────────────
/**
 * Scans step content for common "note-worthy" patterns and returns KeyPoints.
 * Works for both English and Hindi text.
 */
export function extractKeyPoints(content: string): KeyPoint[] {
  const points: KeyPoint[] = []
  const lines = content.split(/\n|\.(?=\s)/).map(l => l.trim()).filter(Boolean)

  for (const line of lines) {
    const lower = line.toLowerCase()
    // Formula detection — contains = and numbers/letters
    if (/[A-Za-z]\s*=\s*[A-Za-z0-9]/.test(line) || lower.includes('formula')) {
      points.push({ text: line, type: 'formula' })
      continue
    }
    // Definition detection
    if (/is defined as|is called|means that|definition:|परिभाषा/.test(lower)) {
      points.push({ text: line, type: 'definition' })
      continue
    }
    // Important / tip markers
    if (/important|remember|note:|key point|सूत्र|याद|महत्वपूर्ण/.test(lower)) {
      points.push({ text: line, type: 'important' })
      continue
    }
    // Tip
    if (/tip:|trick:|shortcut:|hint:/.test(lower)) {
      points.push({ text: line, type: 'tip' })
    }
  }

  return points.slice(0, 8)   // cap at 8 points to avoid overwhelming
}

/**
 * Returns true if a lesson step's content suggests a note-taking pause is
 * appropriate. Directors/teachers should include trigger phrases.
 */
export function shouldTriggerNoteMode(content: string): boolean {
  const lower = content.toLowerCase()
  return /note this|write this down|make a note|note down|📝|important points|key takeaway|याद रखें|note:/.test(lower)
}
