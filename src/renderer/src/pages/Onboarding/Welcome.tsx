import { useEffect, useState, useRef, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { AvatarView } from '../../components/avatar/AvatarView'
import { useStudentStore } from '../../store/studentStore'
import { OnboardingTitlebar } from '../../components/layout/OnboardingTitlebar'

/* Static fallback (only used if AI is completely unreachable) */
const FALLBACK_LINES = [
  'Welcome to EduVex! I\u2019m your AI professor, always by your side.',
  'I\u2019ll teach you every NCERT concept through explanation, practice, and real examples.',
  'Ready to begin your learning journey?',
]

/** Split an AI greeting into sentence-sized chunks for line-by-line reveal */
function splitGreeting(text: string): string[] {
  const raw = text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
  if (raw.length === 1) return [...raw, 'Ready to begin your learning journey?']
  return raw.length > 0 ? raw : FALLBACK_LINES
}

export function Welcome() {
  const navigate        = useNavigate()
  const setProfile      = useStudentStore((s) => s.setProfile)
  const onboardingDone  = useStudentStore((s) => s.onboardingDone)
  const professorName   = useStudentStore((s) => s.professorName)
  const studentName     = useStudentStore((s) => s.name)
  const classNum        = useStudentStore((s) => s.classNum)
  const subjects        = useStudentStore((s) => s.subjects)
  const language        = useStudentStore((s) => s.language)

  const [lines, setLines]       = useState<string[]>(FALLBACK_LINES)
  const [lineIdx, setLineIdx]   = useState(0)
  const [speaking, setSpeaking] = useState(true)
  const [ready, setReady]       = useState(false)
  const [loading, setLoading]   = useState(true)
  const greetFetched             = useRef(false)

  // Fetch AI-generated greeting on mount
  useEffect(() => {
    if (onboardingDone || greetFetched.current) return
    greetFetched.current = true

    const hour = new Date().getHours()
    const timeOfDay = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'
    const returningUser = !!studentName && studentName.length > 0

    window.eduvex?.aiGreet?.({
      studentName:   studentName || undefined,
      professorName: professorName || 'Vex',
      classNum:      classNum || undefined,
      subjects:      subjects.length > 0 ? subjects : undefined,
      language:      language || 'en',
      timeOfDay,
      returningUser,
    })
      .then((res) => {
        if (res?.ok && res.greeting) {
          setLines(splitGreeting(res.greeting))
        }
      })
      .catch(() => { /* keep FALLBACK_LINES */ })
      .finally(() => {
        setLoading(false)
        setLineIdx(0)
        setSpeaking(true)
      })

    // If AI takes too long (>4s), show fallback and start anyway
    const timeout = setTimeout(() => setLoading(false), 4000)
    return () => clearTimeout(timeout)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onboardingDone])

  // Web Speech TTS for each line
  const speakLine = useCallback((text: string) => {
    if (!('speechSynthesis' in window)) return
    window.speechSynthesis.cancel()

    const utt = new SpeechSynthesisUtterance(text)
    utt.rate   = 0.95
    utt.volume = 0.8
    utt.onstart = () => setSpeaking(true)
    utt.onend   = () => setSpeaking(false)
    utt.onerror = () => setSpeaking(false)

    const speak = () => {
      try { window.speechSynthesis.speak(utt) } catch { setSpeaking(false) }
    }
    if (window.speechSynthesis.getVoices().length > 0) {
      speak()
    } else {
      window.speechSynthesis.addEventListener('voiceschanged', speak, { once: true })
      setTimeout(speak, 600)
    }
  }, [])

  useEffect(() => {
    if (onboardingDone || loading) return
    speakLine(lines[lineIdx])
    return () => { window.speechSynthesis?.cancel() }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lineIdx, loading, onboardingDone])

  // Returning users - instant redirect
  useEffect(() => {
    if (onboardingDone) {
      navigate('/dashboard', { replace: true })
      return
    }
    window.eduvex?.getStudent?.().then((student) => {
      const s = student as Record<string, unknown> | null
      if (s?.name && s.class_num) {
        setProfile({
          id:             s.id as number,
          name:           s.name as string,
          classNum:       s.class_num as number,
          language:       (s.language as 'en' | 'hi' | 'ta' | 'te') || 'en',
          subjects:       Array.isArray(s.subjects) ? s.subjects as string[] : JSON.parse((s.subjects as string) || '[]'),
          onboardingDone: true,
        })
        navigate('/dashboard', { replace: true })
      }
    }).catch(() => { /* no existing student */ })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Auto-advance through lines
  useEffect(() => {
    if (onboardingDone || loading) return
    if (lineIdx >= lines.length - 1) { setReady(true); setSpeaking(false); return }
    const delay = Math.min(2800 + lines[lineIdx].length * 28, 5000)
    const t = setTimeout(() => { setSpeaking(true); setLineIdx((i) => i + 1) }, delay)
    return () => clearTimeout(t)
  }, [lineIdx, lines, loading, onboardingDone])

  return (
    <div style={{
      width: '100%', height: '100%', background: '#0A0A0F',
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', padding: '32px 48px', gap: 0,
    }}>
      <OnboardingTitlebar />

      {/* Avatar */}
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.6 }}
        style={{ width: 200, height: 200, flexShrink: 0 }}
      >
        <AvatarView speaking={speaking || loading} gesture={speaking ? 'talking' : loading ? 'thinking' : 'idle'}
          style={{ width: '100%', height: '100%' }} />
      </motion.div>

      {/* Speech bubble */}
      <div style={{ width: '100%', maxWidth: 460, minHeight: 80 }}>
        <AnimatePresence mode="wait">
          {loading ? (
            <motion.div
              key="loading"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              style={{
                padding: '14px 20px', borderRadius: 14,
                background: 'rgba(18,18,26,0.9)',
                border: '1px solid rgba(108,99,255,0.45)',
                boxShadow: '0 0 18px rgba(108,99,255,0.15)',
                fontSize: 15, color: '#8888BB', lineHeight: 1.65,
                textAlign: 'center',
              }}
            >
              <motion.span
                animate={{ opacity: [0.4, 1, 0.4] }}
                transition={{ repeat: Infinity, duration: 1.5 }}
              >
                {professorName} is thinking...
              </motion.span>
            </motion.div>
          ) : (
            <motion.div
              key={lineIdx}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.3 }}
              style={{
                padding: '14px 20px',
                borderRadius: 14,
                background: 'rgba(18,18,26,0.9)',
                border: '1px solid rgba(108,99,255,0.45)',
                boxShadow: '0 0 18px rgba(108,99,255,0.15)',
                fontSize: 15, color: '#E8E8FF', lineHeight: 1.65,
                textAlign: 'center',
              }}
            >
              {lines[lineIdx]}
            </motion.div>
          )}
        </AnimatePresence>
        {/* Progress dots */}
        {!loading && (
          <div style={{ display: 'flex', justifyContent: 'center', gap: 6, marginTop: 10 }}>
            {lines.map((_, i) => (
              <div key={i} style={{
                width: 6, height: 6, borderRadius: '50%',
                background: i <= lineIdx ? '#6C63FF' : '#2A2A40',
                transition: 'background 0.3s',
              }} />
            ))}
          </div>
        )}
      </div>

      {/* App branding */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.5 }}
        style={{ textAlign: 'center', marginTop: 20 }}
      >
        <h1 style={{ fontSize: 36, fontWeight: 900, color: '#F0F0FF', marginBottom: 4 }}>EduVex</h1>
        <p style={{ fontSize: 13, color: '#404060' }}>
          AI NCERT tutor {'\u00B7'} Class 1{'\u2013'}12 {'\u00B7'} Works offline
        </p>
      </motion.div>

      {/* CTA */}
      <AnimatePresence>
        {ready && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            style={{ width: '100%', maxWidth: 360, marginTop: 28 }}
          >
            <Button
              variant="primary" size="lg"
              onClick={() => navigate('/onboarding/profile')}
              style={{ width: '100%', justifyContent: 'center' }}
            >
              Get Started {'\u2192'}
            </Button>
            <p style={{ fontSize: 12, color: '#404060', textAlign: 'center', marginTop: 10 }}>
              {professorName !== 'Vex' ? 'Welcome back, let\u2019s continue!' : 'Setup takes less than 2 minutes'}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}