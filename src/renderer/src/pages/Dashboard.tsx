import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Card } from '../components/ui/Card'
import { SubjectCard } from '../components/progress/SubjectCard'
import { ChapterList } from '../components/progress/ChapterList'
import { useStudentStore } from '../store/studentStore'
import { getClass } from '../../../shared/ncert-manifest'
import { COLORS, SUBJECT_EMOJI } from '../../../shared/constants'
import { BookOpen, Play, X, History, FileText } from 'lucide-react'

export function Dashboard() {
  const navigate  = useNavigate()
  const name          = useStudentStore((s) => s.name)
  const classNum       = useStudentStore((s) => s.classNum)
  const subjects       = useStudentStore((s) => s.subjects)
  const professorName  = useStudentStore((s) => s.professorName)
  const lastLesson     = useStudentStore((s) => s.lastLesson)

  const [selectedSubject, setSelectedSubject] = useState<string | null>(null)

  const subjectsRef = useRef<HTMLDivElement>(null)

  // ── Mastery progress state ───────────────────────────────────────────────
  const [progressMap, setProgressMap] = useState<Record<string, { done: number; avg: number }>>({})
  const studentId = useStudentStore((s) => s.id)

  // ── AI-generated greeting ────────────────────────────────────────────────
  const hour  = new Date().getHours()
  const staticGreet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const [greet, setGreet] = useState(staticGreet)
  const greetFetched = useRef(false)

  useEffect(() => {
    if (greetFetched.current) return
    greetFetched.current = true

    const timeOfDay = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'
    window.eduvex?.aiGreet?.({
      studentName:   name || undefined,
      professorName: professorName || 'Vex',
      classNum:      classNum || undefined,
      subjects:      subjects.length > 0 ? subjects : undefined,
      language:      'en',
      timeOfDay,
      returningUser: true,
    })
      .then((res) => {
        if (res?.ok && res.greeting) {
          // Extract just the first sentence for the header greeting
          const firstLine = res.greeting.split(/[.!?]\s/)[0]
          setGreet(firstLine.length > 80 ? firstLine.slice(0, 77) + '...' : firstLine)
        }
      })
      .catch(() => { /* keep static greeting */ })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const classData       = getClass(classNum)
  const filtered = classData?.subjects.filter((s) =>
    subjects.length === 0 || subjects.includes(s.name)
  ) ?? []
  // Fallback: if stored subjects don't match any manifest names for this class, show ALL
  const displaySubjects = filtered.length > 0 ? filtered : (classData?.subjects ?? [])
  const activeSubject = displaySubjects.find((s) => s.name === selectedSubject)

  // ── Load real mastery from SQLite via IPC ────────────────────────────
  useEffect(() => {
    if (!studentId || displaySubjects.length === 0) return
    Promise.all(
      displaySubjects.map((sub) =>
        window.eduvex
          .getProgress(studentId, sub.name.toLowerCase())
          .then((r) => ({ key: sub.name.toLowerCase(), rows: (r?.progress ?? []) as { mastery_score: number }[] }))
          .catch(() => ({ key: sub.name.toLowerCase(), rows: [] }))
      )
    ).then((results) => {
      const map: Record<string, { done: number; avg: number }> = {}
      results.forEach(({ key, rows }) => {
        const done = rows.filter((r) => r.mastery_score > 0.1).length
        const avg  = rows.length ? rows.reduce((s, r) => s + r.mastery_score, 0) / rows.length : 0
        map[key] = { done, avg }
      })
      setProgressMap(map)
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentId, classNum, subjects.join(',')])

  const handleLearnChapter = (chapterIndex: number, chapterTitle: string) => {
    navigate('/learn', { state: { classNum, subject: activeSubject?.name ?? '', chapterIndex, chapterTitle } })
  }

  const handleContinueLast = () => {
    if (!lastLesson) return
    navigate('/learn', { state: {
      classNum:     lastLesson.classNum,
      subject:      lastLesson.subject,
      chapterIndex: lastLesson.chapterIndex,
      chapterTitle: lastLesson.chapterTitle,
    }})
  }

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: 28, display: 'flex', gap: 24 }}>

      {/* Main column */}
      <div style={{ flex: 1, minWidth: 0 }}>
        {/* Header */}
        <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} style={{ marginBottom: 28 }}>
          <h1 style={{ fontSize: 24, fontWeight: 700, color: COLORS.textPrimary }}>
            {greet}, {name || 'Student'} 👋
          </h1>
          <p style={{ fontSize: 14, color: COLORS.textSecondary }}>
            Class {classNum} · {displaySubjects.length} subject{displaySubjects.length !== 1 ? 's' : ''}
          </p>
        </motion.div>

        {/* Quick start */}
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>

          {/* Continue last lesson */}
          {lastLesson && (
            <Card
              glow="cyan"
              style={{ marginBottom: 12, cursor: 'pointer', transition: 'transform 0.2s' }}
              onClick={handleContinueLast}
              onMouseEnter={(e) => ((e.currentTarget as HTMLDivElement).style.transform = 'scale(1.01)')}
              onMouseLeave={(e) => ((e.currentTarget as HTMLDivElement).style.transform = 'scale(1)')}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div style={{ width: 44, height: 44, borderRadius: 10,
                  background: 'rgba(34,211,160,0.12)', display: 'flex', alignItems: 'center',
                  justifyContent: 'center', fontSize: 20 }}>
                  {SUBJECT_EMOJI[lastLesson.subject] ?? '📚'}
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 10, color: '#22D3A0', fontWeight: 700,
                    textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 2 }}>
                    {professorName} says: continue where you left off
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: COLORS.textPrimary }}>
                    {lastLesson.chapterTitle || `Chapter ${lastLesson.chapterIndex + 1}`}
                  </div>
                  <div style={{ fontSize: 12, color: COLORS.textSecondary }}>
                    Class {lastLesson.classNum} · {lastLesson.subject} · Step {lastLesson.stepIndex + 1}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4,
                  color: '#22D3A0', fontSize: 13, fontWeight: 600 }}>
                  <History size={14} />
                  <span>Resume</span>
                </div>
              </div>
            </Card>
          )}

          <Card
            glow="primary"
            style={{ marginBottom: 24, cursor: 'pointer', transition: 'transform 0.2s' }}
            onClick={() => {
              // Scroll to subjects grid so user picks a subject/chapter first
              subjectsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }}
            onMouseEnter={(e) => ((e.currentTarget as HTMLDivElement).style.transform = 'scale(1.01)')}
            onMouseLeave={(e) => ((e.currentTarget as HTMLDivElement).style.transform = 'scale(1)')}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <div style={{ width: 48, height: 48, borderRadius: 12, background: 'rgba(108,99,255,0.2)',
                display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Play size={22} color={COLORS.primary} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary }}>Start a New Lesson</div>
                <div style={{ fontSize: 13, color: COLORS.textSecondary }}>
                  Pick a subject below to begin a chapter
                </div>
              </div>
              <span style={{ fontSize: 13, color: COLORS.primary }}>Start →</span>
            </div>
          </Card>

          {/* PDF Lesson card */}
          <Card
            style={{ marginBottom: 24, cursor: 'pointer', transition: 'transform 0.2s', border: '1px solid rgba(255,200,60,0.2)' }}
            onClick={() => navigate('/pdf-lesson')}
            onMouseEnter={(e) => ((e.currentTarget as HTMLDivElement).style.transform = 'scale(1.01)')}
            onMouseLeave={(e) => ((e.currentTarget as HTMLDivElement).style.transform = 'scale(1)')}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <div style={{ width: 48, height: 48, borderRadius: 12, background: 'rgba(255,200,60,0.12)',
                display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <FileText size={22} color="#FFC83C" />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 15, fontWeight: 600, color: COLORS.textPrimary }}>Read a PDF with {professorName}</div>
                <div style={{ fontSize: 13, color: COLORS.textSecondary }}>
                  Upload any PDF — {professorName} explains it topic by topic
                </div>
              </div>
              <span style={{ fontSize: 13, color: '#FFC83C' }}>Open →</span>
            </div>
          </Card>
        </motion.div>

        {/* Subjects grid */}
        <motion.div ref={subjectsRef} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}>
          <h2 style={{ fontSize: 16, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
            <BookOpen size={16} color={COLORS.textSecondary} /> Your Subjects
          </h2>
          {displaySubjects.length === 0 ? (
            <div style={{ color: COLORS.textSecondary, fontSize: 14 }}>
              No subjects found for Class {classNum}. Complete onboarding to select subjects.
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 12 }}>
              {displaySubjects.map((sub, i) => {
                const prog = progressMap[sub.name.toLowerCase()] ?? { done: 0, avg: 0 }
                return (
                  <SubjectCard
                    key={sub.name}
                    name={sub.name}
                    chaptersTotal={sub.chapters.length}
                    chaptersDone={prog.done}
                    masteryAvg={prog.avg}
                    index={i}
                    onClick={() => setSelectedSubject(selectedSubject === sub.name ? null : sub.name)}
                  />
                )
              })}
            </div>
          )}
        </motion.div>
      </div>

      {/* Chapter panel */}
      {activeSubject && (
        <motion.div
          initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }}
          style={{
            width: 300, flexShrink: 0,
            background: COLORS.surface, border: `1px solid ${COLORS.border}`,
            borderRadius: 14, overflow: 'hidden', display: 'flex', flexDirection: 'column',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', borderBottom: `1px solid ${COLORS.border}` }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 18 }}>{SUBJECT_EMOJI[activeSubject.name] ?? '📚'}</span>
              <span style={{ fontSize: 14, fontWeight: 600, color: COLORS.textPrimary }}>{activeSubject.name}</span>
            </div>
            <button onClick={() => setSelectedSubject(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: COLORS.textSecondary, padding: 4, lineHeight: 0 }}>
              <X size={14} />
            </button>
          </div>
          <div style={{ flex: 1, overflowY: 'auto', padding: '8px 4px' }}>
            <ChapterList subject={activeSubject} classNum={classNum} onSelect={handleLearnChapter} />
          </div>
        </motion.div>
      )}
    </div>
  )
}
