import { motion } from 'framer-motion'
import { COLORS } from '../../../../shared/constants'

interface MasteryBarProps {
  value:    number    // 0–100
  color?:   string
  height?:  number
  showLabel?: boolean
  animate?: boolean
}

export function MasteryBar({
  value,
  color   = COLORS.primary,
  height  = 6,
  showLabel = false,
  animate   = true,
}: MasteryBarProps) {
  const pct     = Math.max(0, Math.min(100, value))
  const barColor =
    pct >= 90 ? COLORS.success :
    pct >= 70 ? COLORS.primary :
    pct >= 50 ? COLORS.secondary :
    pct >= 25 ? COLORS.warning :
    COLORS.textDisabled

  return (
    <div>
      {showLabel && (
        <div style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          marginBottom: 4,
        }}>
          <span style={{ fontSize: 11, color: COLORS.textSecondary }}>Mastery</span>
          <span style={{ fontSize: 11, color: barColor, fontWeight: 600 }}>{pct}%</span>
        </div>
      )}
      <div
        style={{
          height,
          borderRadius: height,
          background: '#2A2A40',
          overflow: 'hidden',
          width: '100%',
        }}
      >
        <motion.div
          initial={animate ? { width: 0 } : { width: `${pct}%` }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.6, ease: 'easeOut' }}
          style={{ height: '100%', borderRadius: height, background: color || barColor }}
        />
      </div>
    </div>
  )
}
