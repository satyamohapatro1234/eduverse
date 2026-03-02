import { motion } from 'framer-motion'
import { COLORS, SUBJECT_EMOJI } from '../../../../shared/constants'
import { MasteryBar } from './MasteryBar'

interface SubjectCardProps {
  name:          string
  chaptersTotal: number
  chaptersDone:  number
  masteryAvg:    number   // 0–100
  onClick?:      () => void
  index?:        number
}

export function SubjectCard({
  name,
  chaptersTotal,
  chaptersDone,
  masteryAvg,
  onClick,
  index = 0,
}: SubjectCardProps) {
  const emoji    = SUBJECT_EMOJI[name] ?? '📚'
  const pct      = Math.round(masteryAvg)
  const accent   =
    pct >= 90 ? COLORS.success :
    pct >= 50 ? COLORS.primary :
    pct >  0  ? COLORS.secondary :
    COLORS.border

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y:  0 }}
      transition={{ delay: 0.05 * index, duration: 0.3 }}
      onClick={onClick}
      style={{
        cursor:       'pointer',
        background:   COLORS.surface,
        border:       `1px solid ${COLORS.border}`,
        borderRadius: 12,
        padding:      '16px 18px',
        transition:   'all 0.2s',
      }}
      whileHover={{ borderColor: accent, scale: 1.02 }}
      whileTap={{ scale: 0.98 }}
    >
      <div style={{ fontSize: 28, marginBottom: 10 }}>{emoji}</div>

      <div style={{ fontSize: 14, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 2 }}>
        {name}
      </div>

      <div style={{ fontSize: 12, color: COLORS.textSecondary, marginBottom: 10 }}>
        {chaptersDone} / {chaptersTotal} chapters
      </div>

      <MasteryBar value={pct} height={4} />
    </motion.div>
  )
}
