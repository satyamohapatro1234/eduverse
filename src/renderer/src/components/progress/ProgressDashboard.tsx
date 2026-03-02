import { Trophy, BookOpen, Target } from 'lucide-react'
import { COLORS } from '../../../../shared/constants'
import { Card } from '../ui/Card'
import { MasteryBar } from './MasteryBar'

interface SubjectStat {
  name:         string
  emoji:        string
  masteryAvg:   number   // 0–100
  chaptersTotal: number
  chaptersDone:  number
}

interface ProgressDashboardProps {
  subjects:    SubjectStat[]
  totalTime?:  string   // "4h 30m"
  streak?:     number   // days
}

export function ProgressDashboard({ subjects, totalTime, streak }: ProgressDashboardProps) {
  const overallMastery = subjects.length
    ? Math.round(subjects.reduce((s, sub) => s + sub.masteryAvg, 0) / subjects.length)
    : 0

  const mastered = subjects.filter((s) => s.masteryAvg >= 90).length

  return (
    <div>
      {/* Summary cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12, marginBottom: 24 }}>
        <Card style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 28, fontWeight: 700, color: COLORS.primary }}>{overallMastery}%</div>
          <div style={{ fontSize: 12, color: COLORS.textSecondary, marginTop: 4 }}>Overall Mastery</div>
          <MasteryBar value={overallMastery} height={4} animate />
        </Card>

        <Card style={{ textAlign: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <BookOpen size={18} color={COLORS.secondary} />
            <span style={{ fontSize: 28, fontWeight: 700, color: COLORS.textPrimary }}>
              {subjects.reduce((t, s) => t + s.chaptersDone, 0)}
            </span>
          </div>
          <div style={{ fontSize: 12, color: COLORS.textSecondary, marginTop: 4 }}>Chapters Studied</div>
        </Card>

        <Card style={{ textAlign: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <Trophy size={18} color={COLORS.warning} />
            <span style={{ fontSize: 28, fontWeight: 700, color: COLORS.textPrimary }}>{mastered}</span>
          </div>
          <div style={{ fontSize: 12, color: COLORS.textSecondary, marginTop: 4 }}>Subjects Mastered</div>
        </Card>
      </div>

      {/* Per-subject breakdown */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {subjects.map((sub) => (
          <div key={sub.name} style={{
            display: 'flex', alignItems: 'center', gap: 12,
            background: COLORS.surface,
            border: `1px solid ${COLORS.border}`,
            borderRadius: 8,
            padding: '12px 16px',
          }}>
            <span style={{ fontSize: 20, width: 28 }}>{sub.emoji}</span>
            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: COLORS.textPrimary }}>{sub.name}</span>
                <span style={{ fontSize: 12, color: COLORS.textSecondary }}>
                  {sub.chaptersDone}/{sub.chaptersTotal} chapters
                </span>
              </div>
              <MasteryBar value={sub.masteryAvg} height={5} animate />
            </div>
            <span style={{ fontSize: 13, fontWeight: 600, color: COLORS.textSecondary, width: 38, textAlign: 'right' }}>
              {Math.round(sub.masteryAvg)}%
            </span>
          </div>
        ))}
      </div>

      {(totalTime || streak) && (
        <div style={{ display: 'flex', gap: 12, marginTop: 16 }}>
          {streak !== undefined && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: COLORS.textSecondary, fontSize: 13 }}>
              <Target size={14} />
              <span>{streak}-day streak 🔥</span>
            </div>
          )}
          {totalTime && (
            <div style={{ color: COLORS.textSecondary, fontSize: 13 }}>
              Total study time: {totalTime}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
