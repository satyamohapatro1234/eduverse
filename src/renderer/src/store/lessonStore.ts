import { create } from 'zustand'

export type LessonStatus = 'idle' | 'loading' | 'preview' | 'active' | 'paused' | 'doubt' | 'done'

export interface LessonStep {
  stepIndex: number
  totalSteps: number
  type: 'explain' | 'visualize' | 'interact' | 'quiz' | 'summary'
  content: string
  skill_note?: string          // Subject-specific enrichment (formula, mnemonic, diagram note)
  visualization?: {
    tool: string
    config: Record<string, unknown>
  }
}

interface LessonState {
  status: LessonStatus
  subject: string
  chapterTitle: string
  steps: LessonStep[]
  currentStepIndex: number
  transcript: { role: 'vex' | 'student'; text: string; ts: number }[]

  // ── Loading progress (real-time progress bar) ────────────────────────────
  loadingProgress: number   // 0-100
  loadingStage:    string   // human-readable stage label

  // ── Progressive delivery: textbook preview ───────────────────────────────
  textbookPreview: string   // raw textbook text shown while generating
  previewReady:    boolean  // true once preview is loaded

  // ── Adaptive difficulty (Phase 5) ──────────────────────────────────────
  quizDifficulty:     1 | 2 | 3      // 1=easy  2=medium  3=hard
  consecutiveCorrect: number
  consecutiveWrong:   number

  // ── Lesson freeze/thaw (Phase 6) ────────────────────────────────────────
  frozen:             boolean

  startLesson:          (subject: string, chapter: string, steps: LessonStep[]) => void
  nextStep:             () => void
  setStatus:            (s: LessonStatus) => void
  addMessage:           (role: 'vex' | 'student', text: string) => void
  reset:                () => void
  updateQuizResult:     (isCorrect: boolean) => void
  freezeLesson:         () => void
  thawLesson:           () => void
  setLoadingProgress:   (progress: number, stage: string) => void
  setTextbookPreview:   (text: string) => void
  updateSteps:          (steps: LessonStep[]) => void  // silently upgrade steps (teacher/skill)
}

const _savedDiff = (): 1 | 2 | 3 => {
  try {
    const v = Number(localStorage.getItem('eduvex_quiz_diff') ?? 2)
    return (v === 1 || v === 2 || v === 3) ? v : 2
  } catch {
    return 2
  }
}

export const useLessonStore = create<LessonState>((set) => ({
  status: 'idle',
  subject: '',
  chapterTitle: '',
  steps: [],
  currentStepIndex: 0,
  transcript: [],
  quizDifficulty:     _savedDiff(),
  consecutiveCorrect: 0,
  consecutiveWrong:   0,
  frozen:             false,
  loadingProgress:    0,
  loadingStage:       '',
  textbookPreview:    '',
  previewReady:       false,

  startLesson: (subject, chapterTitle, steps) =>
    set({
      status: 'active', subject, chapterTitle, steps, currentStepIndex: 0, transcript: [],
      quizDifficulty: 2, consecutiveCorrect: 0, consecutiveWrong: 0,
      loadingProgress: 100, loadingStage: 'Ready!',
      textbookPreview: '', previewReady: false,
    }),

  setLoadingProgress: (loadingProgress, loadingStage) =>
    set({ loadingProgress, loadingStage }),

  setTextbookPreview: (text: string) =>
    set({ textbookPreview: text, previewReady: true, status: 'preview' }),

  updateSteps: (steps) =>
    set((state) => {
      // Allow updates during active, loading, or preview (progressive delivery)
      if (!steps.length) return {}
      if (!['active', 'loading', 'preview'].includes(state.status)) return {}
      return { steps }
    }),

  nextStep: () =>
    set((state) => {
      if (!state.steps.length) return {}
      return { currentStepIndex: Math.min(state.currentStepIndex + 1, state.steps.length - 1) }
    }),

  setStatus: (status) => set({ status }),

  addMessage: (role, text) =>
    set((state) => ({
      transcript: [...state.transcript, { role, text, ts: Date.now() }]
    })),

  reset: () =>
    set({
      status: 'idle', subject: '', chapterTitle: '', steps: [],
      currentStepIndex: 0, transcript: [],
      quizDifficulty: 2, consecutiveCorrect: 0, consecutiveWrong: 0, frozen: false,
      loadingProgress: 0, loadingStage: '',
      textbookPreview: '', previewReady: false,
    }),

  // Adaptive difficulty: 3 correct in a row → raise; 2 wrong in a row → lower
  updateQuizResult: (isCorrect) =>
    set((state) => {
      const cc = isCorrect ? state.consecutiveCorrect + 1 : 0
      const cw = isCorrect ? 0 : state.consecutiveWrong + 1
      let d = state.quizDifficulty as 1 | 2 | 3
      if (cc >= 3 && d < 3) { d = (d + 1) as 1 | 2 | 3 }
      if (cw >= 2 && d > 1) { d = (d - 1) as 1 | 2 | 3 }
      // Persist across refreshes
      localStorage.setItem('eduvex_quiz_diff', String(d))
      return { quizDifficulty: d, consecutiveCorrect: cc, consecutiveWrong: cw }
    }),

  freezeLesson: () => set({ frozen: true,  status: 'paused' }),
  thawLesson:   () => set({ frozen: false, status: 'active' }),
}))

