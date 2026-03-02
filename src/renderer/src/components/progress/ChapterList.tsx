import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Lock, CheckCircle, Circle, ChevronRight } from 'lucide-react'
import { COLORS } from '../../../../shared/constants'
import { MasteryBar } from './MasteryBar'
import type { NcertSubject } from '../../../../shared/ncert-manifest'

interface ChapterListProps {
  subject:     NcertSubject
  classNum:    number
  /** mastery per chapter index (1-based) */
  masteryMap?: Record<number, number>
  /** which chapters are downloaded (available) */
  available?:  Set<number>
  onSelect?:   (chapterIndex: number, title: string) => void
}

export function ChapterList({
  subject,
  masteryMap  = {},
  available,
  onSelect,
}: ChapterListProps) {
  const [hovered, setHovered] = useState<number | null>(null)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {subject.chapters.map((ch) => {
        const mastery    = Math.round((masteryMap[ch.index] ?? 0) * 100)
        const isLocked   = available !== undefined && !available.has(ch.index)
        const isDone     = mastery >= 90
        const isHovered  = hovered === ch.index

        return (
          <motion.div
            key={ch.index}
            onMouseEnter={() => setHovered(ch.index)}
            onMouseLeave={() => setHovered(null)}
            onClick={() => !isLocked && onSelect?.(ch.index, ch.title)}
            style={{
              display:       'flex',
              alignItems:    'center',
              gap:            12,
              padding:       '10px 14px',
              borderRadius:   8,
              cursor:         isLocked ? 'not-allowed' : 'pointer',
              background:     isHovered && !isLocked ? '#1A1A28' : 'transparent',
              transition:     'background 0.15s',
              opacity:        isLocked ? 0.45 : 1,
            }}
          >
            {/* Status icon */}
            <div style={{ width: 20, flexShrink: 0 }}>
              {isLocked ? (
                <Lock size={14} color={COLORS.textDisabled} />
              ) : isDone ? (
                <CheckCircle size={14} color={COLORS.success} />
              ) : mastery > 0 ? (
                <div style={{
                  width: 14, height: 14, borderRadius: '50%',
                  border: `2px solid ${COLORS.primary}`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  <div style={{
                    width: 6, height: 6, borderRadius: '50%',
                    background: COLORS.primary,
                  }} />
                </div>
              ) : (
                <Circle size={14} color={COLORS.textDisabled} />
              )}
            </div>

            {/* Chapter info */}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{
                fontSize: 13, color: COLORS.textPrimary,
                whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
              }}>
                Ch{ch.index}. {ch.title}
              </div>

              {mastery > 0 && !isLocked && (
                <AnimatePresence>
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    style={{ marginTop: 4 }}
                  >
                    <MasteryBar value={mastery} height={3} animate={false} />
                  </motion.div>
                </AnimatePresence>
              )}
            </div>

            {/* Mastery % */}
            {mastery > 0 && (
              <span style={{ fontSize: 12, color: COLORS.textSecondary, flexShrink: 0 }}>
                {mastery}%
              </span>
            )}

            {/* Arrow on hover */}
            {isHovered && !isLocked && (
              <ChevronRight size={14} color={COLORS.textSecondary} />
            )}
          </motion.div>
        )
      })}
    </div>
  )
}
