import { Card } from '../components/ui/Card'
import { Badge } from '../components/ui/Badge'
import { ProgressBar } from '../components/ui/ProgressBar'
import { useProgress } from '../hooks/useProgress'
import { getMasteryLabel, getMasteryColor, computeSubjectMastery, getWeakChapters } from '../../../shared/mastery-tracker'
import { useStudentStore } from '../store/studentStore'

const SUBJECT_META: Record<string, { emoji: string; total: number }> = {
  mathematics:     { emoji: '📐', total: 15 },
  science:         { emoji: '🔬', total: 15 },
  physics:         { emoji: '⚡', total: 12 },
  chemistry:       { emoji: '🧪', total: 14 },
  biology:         { emoji: '🧬', total: 22 },
  'social science': { emoji: '🌍', total: 11 },
  english:         { emoji: '📖', total:  8 },
  hindi:           { emoji: '🇮🇳', total: 10 },
}

export function Progress() {
  const storeSubjects = useStudentStore((s) => s.subjects)

  // Per-subject progress queries (hooks MUST always be called — filter for display)
  const maths   = useProgress('mathematics')
  const science  = useProgress('science')
  const physics  = useProgress('physics')
  const chemistry = useProgress('chemistry')
  const biology  = useProgress('biology')
  const socialSci = useProgress('social science')
  const english   = useProgress('english')
  const hindi     = useProgress('hindi')

  const allSubjectData = [
    { key: 'mathematics',    label: 'Mathematics',    ...maths },
    { key: 'science',        label: 'Science',        ...science },
    { key: 'physics',        label: 'Physics',        ...physics },
    { key: 'chemistry',      label: 'Chemistry',      ...chemistry },
    { key: 'biology',        label: 'Biology',        ...biology },
    { key: 'social science', label: 'Social Science', ...socialSci },
    { key: 'english',        label: 'English',        ...english },
    { key: 'hindi',          label: 'Hindi',          ...hindi },
  ]

  // Only show subjects the student enrolled in (or all if no preference set)
  const subjectData = storeSubjects.length === 0
    ? allSubjectData
    : allSubjectData.filter((s) =>
        storeSubjects.some((sub) => sub.toLowerCase() === s.label.toLowerCase())
      )

  return (
    <div style={{ flex: 1, padding: 28, overflowY: 'auto' }}>
      <h2 style={{ fontSize: 20, fontWeight: 700, color: '#F0F0FF', marginBottom: 6 }}>Your Progress</h2>
      <p style={{ fontSize: 13, color: '#8080A8', marginBottom: 24 }}>BKT-tracked mastery across subjects</p>

      {/* Subject mastery */}
      <h3 style={{ fontSize: 14, fontWeight: 600, color: '#A0A0C0', marginBottom: 14, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Subject Mastery</h3>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 28 }}>
        {subjectData.map((s) => {
          const meta = SUBJECT_META[s.key] ?? { emoji: '📚', total: 15 }
          const scores = (s.progress ?? []).map((p) => p.masteryScore)
          const overallMastery = computeSubjectMastery(scores)
          const masteryPct = Math.round(overallMastery * 100)
          const chaptersStudied = (s.progress ?? []).length
          const weakChapters = getWeakChapters(s.progress ?? []).length

          return (
            <Card key={s.key} padding={18}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: 22 }}>{meta.emoji}</span>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 600, color: '#F0F0FF' }}>{s.label}</div>
                    <div style={{ fontSize: 12, color: '#8080A8' }}>
                      {chaptersStudied}/{meta.total} chapters studied
                      {weakChapters > 0 && <span style={{ color: '#FFB830' }}> · {weakChapters} weak</span>}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <span style={{ fontSize: 11, color: getMasteryColor(overallMastery) }}>{getMasteryLabel(overallMastery)}</span>
                  <Badge
                    variant={masteryPct >= 70 ? 'success' : masteryPct >= 40 ? 'primary' : 'muted'}
                  >{masteryPct}%</Badge>
                </div>
              </div>
              <ProgressBar value={masteryPct} />
            </Card>
          )
        })}
      </div>

      {/* Weak chapter recommendations */}
      {subjectData.some((s) => getWeakChapters(s.progress ?? []).length > 0) && (
        <>
          <h3 style={{ fontSize: 14, fontWeight: 600, color: '#A0A0C0', marginBottom: 14, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
            Chapters to Revisit
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 28 }}>
            {subjectData.flatMap((s) =>
              getWeakChapters(s.progress ?? []).map((ch) => (
                <Card key={`${s.key}-${ch.chapterIndex}`} padding={14}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600, color: '#F0F0FF' }}>
                        {s.label} · Chapter {ch.chapterIndex + 1}
                      </div>
                      <div style={{ fontSize: 12, color: '#8080A8' }}>
                        Mastery: {getMasteryLabel(ch.masteryScore)} ({Math.round(ch.masteryScore * 100)}%)
                      </div>
                    </div>
                    <Badge variant="warning">Revise</Badge>
                  </div>
                </Card>
              ))
            )}
          </div>
        </>
      )}

      {/* Empty state */}
      {subjectData.every((s) => (s.progress ?? []).length === 0) && (
        <Card padding={28} style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 36, marginBottom: 12 }}>📊</div>
          <div style={{ fontSize: 14, fontWeight: 600, color: '#F0F0FF', marginBottom: 6 }}>No data yet</div>
          <div style={{ fontSize: 13, color: '#8080A8' }}>
            Complete a lesson with quizzes to see your BKT mastery scores here.
          </div>
        </Card>
      )}
    </div>
  )
}

