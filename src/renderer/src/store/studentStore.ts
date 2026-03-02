import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export interface LastLesson {
  subject:      string
  classNum:     number
  chapterIndex: number
  chapterTitle: string
  stepIndex:    number
}

interface StudentState {
  id: number | null
  name: string
  classNum: number
  language: 'en' | 'hi' | 'ta' | 'te'
  subjects: string[]
  onboardingDone: boolean
  professorName: string         // name student gives the AI professor (default "Vex")
  lastLesson: LastLesson | null // most recent lesson — for continue-learning card
  setProfile: (profile: Partial<StudentState>) => void
  setLastLesson: (lesson: LastLesson) => void
  reset: () => void
}

export const useStudentStore = create<StudentState>()(
  persist(
    (set) => ({
      id: null,
      name: '',
      classNum: 9,
      language: 'en',
      subjects: ['Mathematics'],
      onboardingDone: false,
      professorName: 'Vex',
      lastLesson: null,
      setProfile: (profile) => set((state) => ({ ...state, ...profile })),
      setLastLesson: (lesson) => set({ lastLesson: lesson }),
      reset: () =>
        set({ id: null, name: '', classNum: 9, language: 'en', subjects: ['Mathematics'],
              onboardingDone: false, professorName: 'Vex', lastLesson: null }),
    }),
    {
      name: 'eduvex-student',
      partialize: (state) => ({
        id:             state.id,
        name:           state.name,
        classNum:       state.classNum,
        language:       state.language,
        subjects:       state.subjects,
        onboardingDone: state.onboardingDone,
        professorName:  state.professorName,
        lastLesson:     state.lastLesson,
      }),
    }
  )
)
