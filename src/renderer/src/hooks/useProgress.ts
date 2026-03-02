/**
 * useProgress — reads chapter progress from SQLite via IPC.
 * Returns mastery data for the current student.
 */
import { useState, useEffect } from 'react'
import { useStudentStore } from '../store/studentStore'

export interface ChapterProgress {
  subjectId:     string
  chapterIndex:  number
  masteryScore:  number
  lastStudiedAt: string | null
}

export function useProgress(subjectId?: string) {
  const studentId = useStudentStore((s) => s.id)
  const [progress, setProgress] = useState<ChapterProgress[]>([])
  const [loading,  setLoading]  = useState(false)

  useEffect(() => {
    if (!studentId) return
    setLoading(true)

    window.eduvex.getProgress(studentId, subjectId)
      .then((result) => {
        const rows = (result?.progress ?? []) as { chapter_index: number; mastery_score: number; last_studied_at: string | null }[]
        setProgress(rows.map((r) => ({
          subjectId:     subjectId ?? '',
          chapterIndex:  r.chapter_index,
          masteryScore:  r.mastery_score ?? 0,
          lastStudiedAt: r.last_studied_at ?? null,
        })))
      })
      .catch(() => { setProgress([]) })
      .finally(() => setLoading(false))
  }, [studentId, subjectId])

  const getMastery = (sid: string, chIdx: number): number => {
    const row = progress.find(
      (p) => p.subjectId === sid && p.chapterIndex === chIdx
    )
    return row?.masteryScore ?? 0
  }

  return { progress, loading, getMastery }
}
