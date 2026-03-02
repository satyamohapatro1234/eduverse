/**
 * SpeechBubble — P2-09
 * Floats above the avatar, renders text word-by-word while TTS is speaking.
 * Dark glass style with indigo border glow (matches design-system §3.2).
 */
import { useEffect, useState, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'

interface SpeechBubbleProps {
  text:     string   // full content of the current step
  speaking: boolean  // true while TTS audio is playing
  visible:  boolean  // whether the bubble should be shown at all
}

// ── Streaming word reveal ─────────────────────────────────────────────────────
const WORDS_PER_SECOND = 3          // rate when speaking
const INSTANT_WORDS    = 40         // show first N words instantly when not speaking

export function SpeechBubble({ text, speaking, visible }: SpeechBubbleProps) {
  const words       = text.trim().split(/\s+/)
  const [shown, setShown] = useState(0)
  const timerRef    = useRef<ReturnType<typeof setInterval> | null>(null)

  // Reset + replay whenever text or speaking state changes
  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current)
    if (!visible || !text) { setShown(0); return }

    if (!speaking) {
      // No TTS — show up to INSTANT_WORDS immediately
      setShown(Math.min(words.length, INSTANT_WORDS))
      return
    }

    // With TTS playing — stream words gradually
    setShown(0)
    const interval = Math.round(1000 / WORDS_PER_SECOND)
    let current = 0
    timerRef.current = setInterval(() => {
      current += 1
      setShown(current)
      if (current >= words.length && timerRef.current) {
        clearInterval(timerRef.current)
      }
    }, interval)

    return () => { if (timerRef.current) clearInterval(timerRef.current) }
  }, [text, speaking, visible]) // eslint-disable-line react-hooks/exhaustive-deps

  const visibleText = words.slice(0, shown).join(' ')
  // Truncate for bubble display (max ~200 chars)
  const displayText = visibleText.length > 220
    ? visibleText.slice(0, 217) + '…'
    : visibleText

  return (
    <AnimatePresence>
      {visible && displayText && (
        <motion.div
          initial={{ opacity: 0, y: 6, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4, scale: 0.97 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          style={{
            position:     'absolute',
            bottom:       '100%',
            left:         '50%',
            transform:    'translateX(-50%)',
            marginBottom: 10,
            width:        'calc(100% - 24px)',
            maxWidth:     300,
            padding:      '10px 14px',
            borderRadius: 12,
            background:   'rgba(18,18,26,0.92)',
            border:       '1px solid rgba(108,99,255,0.55)',
            boxShadow:    '0 0 16px rgba(108,99,255,0.25), 0 4px 16px rgba(0,0,0,0.5)',
            backdropFilter: 'blur(10px)',
            // Tail pointing down-center
            zIndex: 10,
          }}
        >
          {/* Tail */}
          <div style={{
            position:    'absolute',
            bottom:      -7,
            left:        '50%',
            transform:   'translateX(-50%)',
            width:       0,
            height:      0,
            borderLeft:  '7px solid transparent',
            borderRight: '7px solid transparent',
            borderTop:   '7px solid rgba(108,99,255,0.55)',
          }} />
          <div style={{
            position:    'absolute',
            bottom:      -5,
            left:        '50%',
            transform:   'translateX(-50%)',
            width:       0,
            height:      0,
            borderLeft:  '6px solid transparent',
            borderRight: '6px solid transparent',
            borderTop:   '6px solid rgba(18,18,26,0.92)',
          }} />

          {/* "VEX" label */}
          <div style={{ fontSize: 9, fontWeight: 800, color: '#6C63FF', letterSpacing: '0.1em', marginBottom: 4 }}>
            VEX
          </div>

          {/* Text */}
          <p style={{
            margin:     0,
            fontSize:   12,
            lineHeight: 1.6,
            color:      '#E0E0F5',
            fontFamily: 'Nunito, Inter, sans-serif',
            fontWeight: 500,
          }}>
            {displayText}
            {/* Blinking cursor while speaking */}
            {speaking && shown < words.length && (
              <span style={{ display: 'inline-block', width: 2, height: 12, background: '#6C63FF', marginLeft: 3, verticalAlign: 'middle', animation: 'blink 0.7s step-end infinite' }} />
            )}
          </p>

          <style>{`
            @keyframes blink { 50% { opacity: 0 } }
          `}</style>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
