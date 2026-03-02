import { useState, useRef } from 'react'
import { AnimatePresence, motion } from 'framer-motion'

interface TooltipProps {
  text:       string
  placement?: 'top' | 'bottom' | 'left' | 'right'
  children:   React.ReactNode
}

export function Tooltip({ text, placement = 'top', children }: TooltipProps) {
  const [visible, setVisible] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  const offsetMap = {
    top:    { bottom: '110%', left: '50%', transform: 'translateX(-50%)' },
    bottom: { top: '110%',    left: '50%', transform: 'translateX(-50%)' },
    left:   { right: '110%',  top:  '50%', transform: 'translateY(-50%)' },
    right:  { left:  '110%',  top:  '50%', transform: 'translateY(-50%)' },
  }

  return (
    <div
      ref={ref}
      style={{ position: 'relative', display: 'inline-flex' }}
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={() => setVisible(false)}
    >
      {children}
      <AnimatePresence>
        {visible && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ duration: 0.12 }}
            style={{
              position: 'absolute',
              ...offsetMap[placement],
              pointerEvents: 'none',
              zIndex: 9000,
              background: '#1A1A28',
              border: '1px solid #2A2A40',
              borderRadius: 6,
              padding: '5px 9px',
              fontSize: 12,
              color: '#F0F0FF',
              whiteSpace: 'nowrap',
              boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
            }}
          >
            {text}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
