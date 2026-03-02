import { ElectronAPI } from '@electron-toolkit/preload'

export interface EduvexAPI {
  minimize: () => void
  maximize: () => void
  close: () => void
  saveStudent: (profile: unknown) => Promise<{ ok: boolean; id?: number; error?: string }>
  getStudent: () => Promise<unknown>
  saveKey: (provider: string, key: string) => Promise<{ ok: boolean; error?: string }>
  testKey: (provider: string) => Promise<{ ok: boolean; error?: string }>
  checkOnline: () => Promise<{ online: boolean }>
  startLesson: (payload: unknown) => Promise<{ ok: boolean; lesson?: unknown }>
  onLessonEvent: (cb: (data: unknown) => void) => () => void
  submitDoubt: (payload: unknown) => Promise<unknown>
  vaultDownload: (payload?: { classFilter?: number[]; subjectFilter?: string[] }) => Promise<{ ok: boolean; message?: string; error?: string }>
  vaultQuery: (payload: { classNum: number; subject: string; chapterIndex?: number; query: string; topK?: number }) => Promise<{ ok: boolean; results?: unknown[]; error?: string }>
  vaultStats: (classFilter?: number) => Promise<{ download?: { total: number; done: number; percent: number }; index?: unknown; error?: string }>
  vaultIngest: () => Promise<{ ok: boolean; error?: string }>
  vaultPath:  () => Promise<{ vault: string; chroma: string }>
  onVaultProgress: (cb: (progress: { total: number; done: number; percent: number; current?: string }) => void) => () => void
  ttsSpeak: (text: string, voice?: string, speed?: number) => Promise<{ ok: boolean; audio_b64?: string; engine: string; error?: string }>
  resolveDoubt: (payload: {
    question: string
    currentStep?: Record<string, unknown>
    subject: string
    classNum: number
    chapterIndex: number
    attempt: number
  }) => Promise<{ ok: boolean; strategy?: string; label?: string; response?: string; resolved?: boolean; next_attempt?: number; doubt_type?: string; error?: string }>
  openclawRun: (payload: {
    action: 'p5' | 'plot' | 'run_python' | 'run_shell' | 'write_file' | 'search_github' | 'spawn_skill_agent' | 'generate_diagram' | 'manim'
    concept?: string
    subject?: string
    context?: string
    code?:    string
    command?: string
    path?:    string
    content?: string
    query?:   string
    skill?:   string
    task?:    string
    quality?: string
  }) => Promise<{ ok: boolean; code?: string; plot_b64?: string; output?: string; error?: string; video_b64?: string; svg?: string; response?: string; results?: unknown[]; stdout?: string; stderr?: string }>
  openclawAgent: (payload: {
    task:     string
    subject:  string
    context?: string
  }) => Promise<{ ok: boolean; response?: string; tool_calls?: string[]; model_used?: string; error?: string }>
  generateQuiz: (payload: {
    classNum:      number
    subject:       string
    chapterIndex:  number
    topic:         string
    numQuestions?: number
    difficulty?:   string
  }) => Promise<{ ok: boolean; questions?: QuizQuestion[]; topic?: string; source?: string; error?: string }>
  manimRender: (payload: {
    concept: string
    subject: string
    context?: string
    quality?: string
  }) => Promise<{ ok: boolean; video_b64?: string; code?: string; error?: string }>
  generateDiagram: (payload: {
    concept: string
    subject: string
    context?: string
  }) => Promise<{ ok: boolean; svg?: string; label?: string; source?: string; error?: string }>
  sendWorkspaceState: (state: unknown) => Promise<{ ok: boolean }>
  getProgress: (studentId: number, subjectId?: string) => Promise<{ ok: boolean; progress?: unknown[]; error?: string }>
  sessionSave: (payload: {
    studentId: number; subjectId: string; chapterIndex: number;
    lastStepIndex: number; transcript?: unknown[]
  }) => Promise<{ ok: boolean; sessionId?: number; error?: string }>
  sessionEnd: (payload: {
    studentId: number; subjectId?: string; sessionId?: number
  }) => Promise<{ ok: boolean; error?: string }>
  lessonResume: (studentId: number, subjectId: string, chapterIndex: number) =>
    Promise<{ ok: boolean; sessionId?: number; lastStepIndex?: number; transcript?: unknown[]; error?: string }>
  quizAnswer: (payload: {
    sessionId: number; studentId: number; question: string;
    studentAnswer: string; correctAnswer: string; isCorrect: boolean;
    difficulty: number; timeTakenMs?: number
  }) => Promise<{ ok: boolean; error?: string }>
  exploreAsk: (payload: { query: string; classNum?: number; subject?: string; topK?: number }) =>
    Promise<{ ok: boolean; answer?: string; sources?: unknown[]; error?: string }>
  revisionGenerate: (payload: { classNum?: number; subject?: string; chapterIndex?: number; topic?: string }) =>
    Promise<{ ok: boolean; flashcards?: { front: string; back: string }[]; questions?: QuizQuestion[]; error?: string }>
  pyqSearch: (payload: {
    classNum: number; subject: string; query: string;
    yearFrom?: number; yearTo?: number; topK?: number
  }) => Promise<{ ok: boolean; results?: PYQResult[]; message?: string; error?: string }>
  pyqAdd: (payload: {
    classNum: number; subject: string; year: number;
    question: string; answerKey?: string; marks?: number; questionType?: string
  }) => Promise<{ ok: boolean; id?: string; error?: string }>
  /** Check if Servam regional LLM is installed in local Ollama. */
  checkServamStatus: () => Promise<{ available: boolean; model?: string; error?: string }>
  /** Solve NCERT exercise using Socratic method (guide → hints → answer). */
  solveExercise: (payload: {
    question:       string
    subject:        string
    classNum:       number
    hintLevel:      number
    studentAnswer?: string
    history?:       { role: string; content: string }[]
    chapterIndex?:  number
    language?:      string
    professorName?: string
  }) => Promise<{ ok: boolean; response?: string; hint_level?: number; next_hint_available?: boolean; key_point?: string; model_used?: string; error?: string }>
  /** Load a PDF and split into topics. */
  pdfLoad: (payload: { source: string; subject?: string }) =>
    Promise<{ ok: boolean; total_pages?: number; topics?: PDFTopic[]; error?: string }>
  /** Generate an explanation for one PDF topic. */
  pdfExplain: (payload: {
    topicTitle:    string
    topicContent:  string
    subject?:      string
    language?:     string
    professorName?: string
  }) => Promise<{ ok: boolean; explanation?: string; key_points?: PDFKeyPoint[]; model_used?: string; error?: string }>
  /** Context-aware AI chat — conversational AI across all pages. */
  aiChat: (payload: {
    message:       string
    context?:      Record<string, unknown>
    history?:      { role: string; content: string }[]
    professorName?: string
    studentName?:  string
    classNum?:     number
    language?:     string
  }) => Promise<{ ok: boolean; reply?: string; model_used?: string; error?: string }>
  /** AI-generated dynamic greeting for Welcome/Dashboard. */
  aiGreet: (payload: {
    studentName?:   string
    professorName?: string
    classNum?:      number
    subjects?:      string[]
    language?:      string
    timeOfDay?:     string
    returningUser?: boolean
  }) => Promise<{ ok: boolean; greeting?: string; model_used?: string; error?: string }>
  /** Adaptive remediation — diagnose misconception and re-teach at appropriate level. */
  remediate: (payload: {
    question:         string
    studentAnswer:    string
    correctAnswer:    string
    explanation?:     string
    subject?:         string
    classNum?:        number
    chapterIndex?:    number
    consecutiveWrong?: number
    topicContext?:    string
  }) => Promise<{ ok: boolean; diagnosis?: string; prerequisite?: string; remedial_content?: string; follow_up_quiz?: unknown; level_dropped?: number; model_used?: string; error?: string }>
  /** Listen for route-navigation events sent from the native Electron menu. */
  onNavigate: (cb: (route: string) => void) => () => void
  /** Listen for profile-reset events sent from the native Electron menu. */
  onResetProfile: (cb: () => void) => () => void
}

export interface PDFTopic {
  title:      string
  page_start: number
  page_end:   number
  content:    string
}

export interface PDFKeyPoint {
  text: string
  type: 'important' | 'definition' | 'formula' | 'tip'
}

export interface PYQResult {
  question:      string
  year:          number
  marks:         number
  question_type: string
  answer_key:    string
  score:         number
}

export interface QuizQuestion {
  question:    string
  options:     { A: string; B: string; C: string; D: string }
  answer:      string  // "A" | "B" | "C" | "D"
  explanation: string
}

declare global {
  interface Window {
    electron: ElectronAPI
    eduvex: EduvexAPI
  }
}
