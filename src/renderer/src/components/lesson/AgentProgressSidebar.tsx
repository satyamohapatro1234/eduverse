/**
 * AgentProgressSidebar — Collapsible sidebar pill showing real-time AI agent progress.
 *
 * Default state: Small floating pill "Vex is preparing… 62%"
 * Expanded state: Cards per agent with educational labels, progress bars, and status.
 *
 * Maps progressive pipeline stages to user-friendly agent labels.
 */
import { useState, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { COLORS } from '../../../../shared/constants'
import { ChevronDown, ChevronUp, Brain, BookOpen, Sparkles, Wand2, CheckCircle2, Loader2 } from 'lucide-react'

interface AgentProgressProps {
  progress: number          // 0-100
  stage: string             // raw stage text from SSE
  status: 'loading' | 'preview' | 'active' | 'idle' | string
}

// ── Map raw stage text to structured agent cards ─────────────────────────────

interface AgentCard {
  id: string
  label: string
  icon: typeof Brain
  description: string
  status: 'waiting' | 'active' | 'done'
  progress: number
}

function deriveAgentCards(progress: number, stage: string): AgentCard[] {
  const stageLower = stage.toLowerCase()

  const cards: AgentCard[] = [
    {
      id: 'vault',
      label: 'NCERT Vault',
      icon: BookOpen,
      description: 'Retrieving textbook content from your vault',
      status: progress >= 20 ? 'done' : progress >= 5 ? 'active' : 'waiting',
      progress: progress >= 20 ? 100 : progress >= 5 ? Math.min(((progress - 5) / 15) * 100, 99) : 0,
    },
    {
      id: 'director',
      label: 'Lesson Director',
      icon: Brain,
      description: 'Planning lesson structure & step sequence',
      status: progress >= 55 ? 'done' : progress >= 20 ? 'active' : 'waiting',
      progress: progress >= 55 ? 100 : progress >= 20 ? Math.min(((progress - 20) / 35) * 100, 99) : 0,
    },
    {
      id: 'teacher',
      label: 'Teacher Rewrite',
      icon: Wand2,
      description: 'Rewriting in your professor\'s teaching style',
      status: progress >= 75 ? 'done' : progress >= 55 ? 'active' : 'waiting',
      progress: progress >= 75 ? 100 : progress >= 55 ? Math.min(((progress - 55) / 20) * 100, 99) : 0,
    },
    {
      id: 'skills',
      label: 'Skill Enrichment',
      icon: Sparkles,
      description: 'Adding visuals, analogies, and interactive elements',
      status: progress >= 95 ? 'done' : progress >= 75 ? 'active' : 'waiting',
      progress: progress >= 95 ? 100 : progress >= 75 ? Math.min(((progress - 75) / 20) * 100, 99) : 0,
    },
  ]

  // Fine-tune active card based on stage text
  if (stageLower.includes('cache')) {
    cards[0].description = 'Checking lesson cache…'
  } else if (stageLower.includes('vault') || stageLower.includes('ncert')) {
    cards[0].description = 'Querying NCERT vault for relevant content…'
    cards[0].status = 'active'
  } else if (stageLower.includes('director') || stageLower.includes('planning')) {
    cards[1].description = 'AI Director is planning your lesson…'
  } else if (stageLower.includes('extract') || stageLower.includes('steps')) {
    cards[1].description = 'Extracting lesson steps from AI output…'
  } else if (stageLower.includes('teacher') || stageLower.includes('rewrite') || stageLower.includes('personality')) {
    cards[2].description = 'Applying teacher personality & subject expertise…'
  } else if (stageLower.includes('skill') || stageLower.includes('enrich') || stageLower.includes('visual')) {
    cards[3].description = 'Enriching with visuals & interactive elements…'
  } else if (stageLower.includes('ready') || stageLower.includes('final')) {
    cards[3].description = 'Finalising your personalised lesson!'
  }

  return cards
}

// ── Component ────────────────────────────────────────────────────────────────

export function AgentProgressSidebar({ progress, stage, status }: AgentProgressProps) {
  const [expanded, setExpanded] = useState(false)

  const cards = useMemo(() => deriveAgentCards(progress, stage), [progress, stage])
  const activeCard = cards.find(c => c.status === 'active')

  // Only show during loading/preview
  if (status !== 'loading' && status !== 'preview') return null

  const pct = Math.min(Math.max(progress, 0), 100)

  return (
    <div style={{
      position: 'fixed',
      bottom: 20,
      right: 20,
      zIndex: 1000,
      maxWidth: expanded ? 320 : 'auto',
      minWidth: expanded ? 280 : 'auto',
    }}>
      <AnimatePresence mode="wait">
        {!expanded ? (
          /* ── Collapsed pill ─────── */
          <motion.button
            key="pill"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            transition={{ duration: 0.3 }}
            onClick={() => setExpanded(true)}
            style={{
              display: 'flex', alignItems: 'center', gap: 8,
              padding: '8px 16px', borderRadius: 24,
              background: 'rgba(18,18,24,0.95)',
              border: `1px solid ${COLORS.border}`,
              cursor: 'pointer',
              boxShadow: '0 4px 20px rgba(0,0,0,0.4)',
              color: COLORS.textPrimary,
              fontSize: 12, fontWeight: 500,
            }}
          >
            {/* Spinning loader */}
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ duration: 2, repeat: Infinity, ease: 'linear' }}
              style={{ lineHeight: 0 }}
            >
              <Loader2 size={14} color={COLORS.primary} />
            </motion.div>

            <span>
              {activeCard
                ? `${activeCard.label}… ${pct}%`
                : `Vex is preparing… ${pct}%`}
            </span>

            <ChevronUp size={12} color={COLORS.textSecondary} />
          </motion.button>
        ) : (
          /* ── Expanded panel ─────── */
          <motion.div
            key="panel"
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            transition={{ duration: 0.3 }}
            style={{
              borderRadius: 16,
              background: 'rgba(18,18,24,0.97)',
              border: `1px solid ${COLORS.border}`,
              boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
              overflow: 'hidden',
            }}
          >
            {/* Header */}
            <button
              onClick={() => setExpanded(false)}
              style={{
                width: '100%',
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '12px 16px',
                background: 'rgba(108,99,255,0.08)',
                border: 'none', borderBottom: `1px solid ${COLORS.border}`,
                cursor: 'pointer', color: COLORS.textPrimary,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Brain size={14} color={COLORS.primary} />
                <span style={{ fontSize: 13, fontWeight: 600 }}>AI Agents</span>
                <span style={{
                  fontSize: 10, padding: '2px 6px', borderRadius: 10,
                  background: 'rgba(108,99,255,0.2)', color: '#B8B4FF',
                }}>
                  {pct}%
                </span>
              </div>
              <ChevronDown size={14} color={COLORS.textSecondary} />
            </button>

            {/* Agent cards */}
            <div style={{ padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: 6 }}>
              {cards.map((card) => {
                const Icon = card.icon
                const isActive = card.status === 'active'
                const isDone   = card.status === 'done'

                return (
                  <div
                    key={card.id}
                    style={{
                      padding: '10px 12px', borderRadius: 10,
                      background: isActive ? 'rgba(108,99,255,0.08)' : 'transparent',
                      border: isActive
                        ? `1px solid rgba(108,99,255,0.25)`
                        : `1px solid transparent`,
                      transition: 'all 0.3s ease',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      {isDone ? (
                        <CheckCircle2 size={14} color="#4CAF50" />
                      ) : isActive ? (
                        <motion.div
                          animate={{ rotate: 360 }}
                          transition={{ duration: 2, repeat: Infinity, ease: 'linear' }}
                          style={{ lineHeight: 0 }}
                        >
                          <Loader2 size={14} color={COLORS.primary} />
                        </motion.div>
                      ) : (
                        <Icon size={14} color={COLORS.textDisabled} />
                      )}

                      <span style={{
                        fontSize: 12, fontWeight: 600,
                        color: isDone ? '#81C784' : isActive ? COLORS.textPrimary : COLORS.textDisabled,
                      }}>
                        {card.label}
                      </span>

                      {isDone && (
                        <span style={{ fontSize: 10, color: '#81C784', marginLeft: 'auto' }}>Done</span>
                      )}
                    </div>

                    <p style={{
                      fontSize: 10, color: COLORS.textSecondary, margin: 0,
                      opacity: isDone ? 0.5 : 1,
                    }}>
                      {card.description}
                    </p>

                    {/* Mini progress bar for active card */}
                    {isActive && (
                      <div style={{
                        marginTop: 6, height: 2, borderRadius: 999,
                        background: 'rgba(255,255,255,0.06)', overflow: 'hidden',
                      }}>
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${card.progress}%` }}
                          transition={{ duration: 0.5 }}
                          style={{
                            height: '100%', borderRadius: 999,
                            background: 'linear-gradient(90deg, #6C63FF, #9B8FFF)',
                          }}
                        />
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            {/* Overall progress bar */}
            <div style={{
              padding: '8px 16px 12px', borderTop: `1px solid ${COLORS.border}`,
            }}>
              <div style={{ height: 3, borderRadius: 999, background: 'rgba(255,255,255,0.06)', overflow: 'hidden' }}>
                <div style={{
                  height: '100%', width: `${pct}%`,
                  borderRadius: 999,
                  background: pct >= 90
                    ? 'linear-gradient(90deg, #4CAF50, #81C784)'
                    : 'linear-gradient(90deg, #6C63FF, #9B8FFF)',
                  transition: 'width 0.8s cubic-bezier(0.4,0,0.2,1)',
                }} />
              </div>
              <div style={{
                display: 'flex', justifyContent: 'space-between', marginTop: 4,
                fontSize: 9, color: COLORS.textDisabled,
              }}>
                <span>{stage || 'Preparing…'}</span>
                <span>{pct}%</span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
