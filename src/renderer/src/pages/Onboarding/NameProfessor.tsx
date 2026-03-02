/**
 * NameProfessor — Step 2 of onboarding (after ProfileSetup).
 * Shows the AI avatar with an animated intro speech, then lets the
 * student name their professor. The name is stored in studentStore
 * and used everywhere Vex speaks.
 */
import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { AvatarView } from '../../components/avatar/AvatarView'
import { useStudentStore } from '../../store/studentStore'
import { Sparkles } from 'lucide-react'
import { OnboardingTitlebar } from '../../components/layout/OnboardingTitlebar'

// ── Intro script lines (animate one at a time) ────────────────────────────────
const INTRO_LINES = [
  (name: string) =>
    `Hello${name ? `, ${name}` : ''}! I'm your AI professor — built to help you master every NCERT concept, step by step.`,
  () =>
    `I won't just give you answers. I'll ask you "why" and "what if" so that knowledge sticks for life.`,
  () =>
    `You can ask me any doubt, any time — in the middle of a lesson or while solving exercises.`,
  () => `What would you like to call me?`,
]

export function NameProfessor() {
  const navigate      = useNavigate()
  const studentName   = useStudentStore((s) => s.name)
  const setProfile    = useStudentStore((s) => s.setProfile)

  const [lineIndex,    setLineIndex]    = useState(0)
  const [profName,     setProfName]     = useState('Vex')
  const [inputShown,   setInputShown]   = useState(false)
  const [speaking,     setSpeaking]     = useState(true)

  // Auto-advance through intro lines
  useEffect(() => {
    if (lineIndex >= INTRO_LINES.length - 1) {
      setInputShown(true)
      setSpeaking(false)
      return
    }
    const delay = 3000 + INTRO_LINES[lineIndex](studentName).length * 30
    const timer = setTimeout(() => {
      setSpeaking(true)
      setLineIndex((i) => i + 1)
    }, Math.min(delay, 5500))
    return () => clearTimeout(timer)
  }, [lineIndex, studentName])

  const handleContinue = () => {
    const trimmed = profName.trim() || 'Vex'
    setProfile({ professorName: trimmed })
    navigate('/onboarding/apikeys')
  }

  const currentLine = INTRO_LINES[lineIndex](studentName)

  return (
    <div style={{
      width: '100%', height: '100%',
      background: '#0A0A0F',
      display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center',
      padding: 32, gap: 0,
    }}>
      <OnboardingTitlebar />

      {/* Step indicator */}
      <p style={{ fontSize: 12, color: '#606080', marginBottom: 12, letterSpacing: '0.04em' }}>Step 2 of 5</p>

      {/* Avatar */}
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.5 }}
        style={{ width: 220, height: 220, flexShrink: 0 }}
      >
        <AvatarView speaking={speaking} gesture={speaking ? 'talking' : 'idle'} style={{ width: '100%', height: '100%' }} />
      </motion.div>

      {/* Speech bubble */}
      <motion.div
        style={{ width: '100%', maxWidth: 460, minHeight: 90, position: 'relative' }}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={lineIndex}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.35 }}
            style={{
              padding: '16px 20px',
              borderRadius: 14,
              background: 'rgba(18,18,26,0.92)',
              border: '1px solid rgba(108,99,255,0.5)',
              boxShadow: '0 0 20px rgba(108,99,255,0.18)',
              fontSize: 15,
              color: '#E8E8FF',
              lineHeight: 1.7,
              textAlign: 'center',
            }}
          >
            {currentLine}
          </motion.div>
        </AnimatePresence>

        {/* Skip dots — click any to jump to input */}
        <div style={{ display: 'flex', justifyContent: 'center', gap: 6, marginTop: 12 }}>
          {INTRO_LINES.map((_, i) => (
            <button
              key={i}
              onClick={() => {
                setLineIndex(INTRO_LINES.length - 1)
                setInputShown(true)
                setSpeaking(false)
              }}
              style={{
                width: 7, height: 7, borderRadius: '50%', border: 'none', cursor: 'pointer',
                background: i === lineIndex ? '#6C63FF' : '#2A2A40', padding: 0,
                transition: 'background 0.2s',
              }}
            />
          ))}
        </div>
      </motion.div>

      {/* Name input — fades in when last line reached */}
      <AnimatePresence>
        {inputShown && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            style={{ width: '100%', maxWidth: 400, marginTop: 28 }}
          >
            {/* Professor name field */}
            <div style={{ marginBottom: 16 }}>
              <label style={{ display: 'block', fontSize: 13, color: '#8080A8', marginBottom: 8, textAlign: 'center' }}>
                Give your professor a name (or keep "Vex")
              </label>
              <div style={{ position: 'relative' }}>
                <Sparkles
                  size={15}
                  color="#6C63FF"
                  style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
                />
                <input
                  type="text"
                  value={profName}
                  onChange={(e) => setProfName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleContinue()}
                  placeholder="e.g. Vex, Aurora, Nova…"
                  autoFocus
                  maxLength={20}
                  style={{
                    width: '100%',
                    padding: '10px 14px 10px 36px',
                    borderRadius: 10,
                    border: '1px solid #2A2A40',
                    background: '#12121A',
                    color: '#F0F0FF',
                    fontSize: 16,
                    fontWeight: 600,
                    outline: 'none',
                    textAlign: 'center',
                    letterSpacing: '0.03em',
                    boxSizing: 'border-box',
                  }}
                  onFocus={(e) => (e.target.style.borderColor = '#6C63FF')}
                  onBlur={(e)  => (e.target.style.borderColor = '#2A2A40')}
                />
              </div>
              {profName.trim() && (
                <p style={{ fontSize: 12, color: '#6C63FF', marginTop: 6, textAlign: 'center' }}>
                  ✨ Your professor will be called "{profName.trim()}"
                </p>
              )}
            </div>

            <Button
              variant="primary"
              size="lg"
              onClick={handleContinue}
              style={{ width: '100%', justifyContent: 'center' }}
            >
              Let's get started →
            </Button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
