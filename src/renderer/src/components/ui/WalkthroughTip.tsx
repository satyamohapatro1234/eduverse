/**
 * WalkthroughTip — P8-12
 * A positioned onboarding tooltip that highlights UI elements during the
 * first lesson. Only shown if `seen` is false in localStorage.
 *
 * Usage:
 *   <WalkthroughTip
 *     id="tip-next-btn"
 *     message="Click here to move to the next step"
 *     position="top"
 *   >
 *     <button>Next</button>
 *   </WalkthroughTip>
 */
import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'

interface WalkthroughTipProps {
  /** Unique id used for localStorage persistence */
  id:        string
  /** The tooltip message to display */
  message:   string
  /** Position relative to child element */
  position?: 'top' | 'bottom' | 'left' | 'right'
  children:  React.ReactNode
}

const TIP_KEY = 'eduvex:walkthrough_seen'

function getTipsSeen(): Set<string> {
  try {
    const raw = localStorage.getItem(TIP_KEY)
    return new Set(raw ? JSON.parse(raw) : [])
  } catch {
    return new Set()
  }
}

function markTipSeen(id: string): void {
  const seen = getTipsSeen()
  seen.add(id)
  localStorage.setItem(TIP_KEY, JSON.stringify([...seen]))
}

export function WalkthroughTip({ id, message, position = 'top', children }: WalkthroughTipProps) {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const seen = getTipsSeen()
    if (!seen.has(id)) setVisible(true)
  }, [id])

  const dismiss = () => {
    markTipSeen(id)
    setVisible(false)
  }

  // Position offset styles
  const posStyle: React.CSSProperties = (() => {
    switch (position) {
      case 'top':    return { bottom: '110%', left: '50%', transform: 'translateX(-50%)' }
      case 'bottom': return { top:    '110%', left: '50%', transform: 'translateX(-50%)' }
      case 'left':   return { right:  '110%', top:  '50%', transform: 'translateY(-50%)' }
      case 'right':  return { left:   '110%', top:  '50%', transform: 'translateY(-50%)' }
    }
  })()

  return (
    <div style={{ position: 'relative', display: 'inline-block' }}>
      {children}

      <AnimatePresence>
        {visible && (
          <motion.div
            initial={{ opacity: 0, y: position === 'top' ? 6 : -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: position === 'top' ? 6 : -6 }}
            transition={{ duration: 0.25 }}
            role="tooltip"
            aria-live="polite"
            style={{
              position:     'absolute',
              ...posStyle,
              zIndex:       1000,
              background:   '#6C63FF',
              color:        '#fff',
              fontSize:     12,
              padding:      '8px 12px',
              borderRadius: 8,
              maxWidth:     220,
              textAlign:    'center',
              whiteSpace:   'normal',
              boxShadow:    '0 4px 20px rgba(108,99,255,0.4)',
              lineHeight:   1.4,
              cursor:       'default',
            }}
            onClick={dismiss}
          >
            {message}
            <button
              onClick={(e) => { e.stopPropagation(); dismiss() }}
              aria-label="Dismiss tip"
              style={{
                position:   'absolute',
                top:        4,
                right:      6,
                background: 'transparent',
                border:     'none',
                color:      'rgba(255,255,255,0.7)',
                fontSize:   14,
                cursor:     'pointer',
                lineHeight: 1,
                padding:    0,
              }}
            >
              ×
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** Reset all walkthrough tips (e.g. user clicks "Reset tips" in Settings) */
export function resetWalkthrough(): void {
  localStorage.removeItem(TIP_KEY)
}
