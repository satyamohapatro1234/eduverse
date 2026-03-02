import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'
import { IPC } from '../shared/ipc-types'

// Custom EduVex API exposed to the renderer
const eduvexAPI = {
  // Window controls
  minimize: ()                    => ipcRenderer.send(IPC.WIN_MINIMIZE),
  maximize: ()                    => ipcRenderer.send(IPC.WIN_MAXIMIZE),
  close:    ()                    => ipcRenderer.send(IPC.WIN_CLOSE),

  // Student
  saveStudent:  (profile: unknown)            => ipcRenderer.invoke(IPC.STUDENT_SAVE, profile),
  getStudent:   ()                            => ipcRenderer.invoke(IPC.STUDENT_GET),

  // API keys
  saveKey:  (provider: string, key: string)   => ipcRenderer.invoke(IPC.KEY_SAVE, { provider, key }),
  testKey:  (provider: string)                => ipcRenderer.invoke(IPC.KEY_TEST, { provider }),

  // Network
  checkOnline: ()                             => ipcRenderer.invoke(IPC.CHECK_ONLINE),

  // Lesson
  startLesson: (payload: unknown)             => ipcRenderer.invoke(IPC.START_LESSON, payload),
  onLessonEvent: (cb: (data: unknown) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: unknown) => cb(data)
    ipcRenderer.on(IPC.LESSON_EVENT, handler)
    return () => ipcRenderer.removeListener(IPC.LESSON_EVENT, handler)
  },

  // Vault
  vaultDownload: (payload?: { classFilter?: number[]; subjectFilter?: string[] }) =>
    ipcRenderer.invoke(IPC.VAULT_DOWNLOAD, payload),
  vaultQuery: (payload: { classNum: number; subject: string; chapterIndex?: number; query: string; topK?: number }) =>
    ipcRenderer.invoke(IPC.VAULT_QUERY, payload),
  vaultStats: (classFilter?: number) => ipcRenderer.invoke(IPC.VAULT_STATS, { classFilter }),
  vaultIngest: () => ipcRenderer.invoke(IPC.VAULT_INGEST),
  vaultPath:  () => ipcRenderer.invoke(IPC.VAULT_PATH),

  onVaultProgress: (cb: (progress: { total: number; done: number; percent: number; current?: string }) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, data: { total: number; done: number; percent: number; current?: string }) => cb(data)
    ipcRenderer.on(IPC.VAULT_PROGRESS, handler)
    return () => ipcRenderer.removeListener(IPC.VAULT_PROGRESS, handler)
  },

  // TTS
  ttsSpeak: (text: string, voice?: string, speed?: number) =>
    ipcRenderer.invoke(IPC.TTS_SPEAK, { text, voice, speed }),

  // Doubt engine
  resolveDoubt: (payload: {
    question: string
    currentStep?: Record<string, unknown>
    subject: string
    classNum: number
    chapterIndex: number
    attempt: number
  }) => ipcRenderer.invoke(IPC.DOUBT_RESOLVE, payload),

  // OpenClaw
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
  }) => ipcRenderer.invoke(IPC.OPENCLAW_RUN, payload),

  // OpenClaw agentic mode — AutoGen AssistantAgent with 9 tools
  openclawAgent: (payload: {
    task:     string
    subject:  string
    context?: string
  }) => ipcRenderer.invoke(IPC.OPENCLAW_AGENT, payload),

  // Quiz Generate (Phase 4)
  generateQuiz: (payload: {
    classNum:      number
    subject:       string
    chapterIndex:  number
    topic:         string
    numQuestions?: number
    difficulty?:   string
  }) => ipcRenderer.invoke(IPC.QUIZ_GENERATE, payload),

  // Manim Render (Phase 4)
  manimRender: (payload: {
    concept: string
    subject: string
    context?: string
    quality?: string
  }) => ipcRenderer.invoke(IPC.MANIM_RENDER, payload),

  // Diagram Generate (Phase 4)
  generateDiagram: (payload: {
    concept: string
    subject: string
    context?: string
  }) => ipcRenderer.invoke(IPC.DIAGRAM_GEN, payload),

  // Workspace State (Context Bridge P3-08)
  sendWorkspaceState: (state: unknown) => ipcRenderer.invoke(IPC.WORKSPACE_STATE, state),

  // Progress
  getProgress: (studentId: number, subjectId?: string) =>
    ipcRenderer.invoke(IPC.PROGRESS_GET, { studentId, subjectId }),

  // Session save / resume (Phase 5)
  sessionSave: (payload: {
    studentId: number; subjectId: string; chapterIndex: number;
    lastStepIndex: number; transcript?: unknown[]
  }) => ipcRenderer.invoke(IPC.SESSION_SAVE, payload),

  sessionEnd: (payload: {
    studentId: number; subjectId?: string; sessionId?: number
  }) => ipcRenderer.invoke(IPC.SESSION_END, payload),

  lessonResume: (studentId: number, subjectId: string, chapterIndex: number) =>
    ipcRenderer.invoke(IPC.LESSON_RESUME, { studentId, subjectId, chapterIndex }),

  // Quiz answer (Phase 5)
  quizAnswer: (payload: {
    sessionId: number; studentId: number; question: string;
    studentAnswer: string; correctAnswer: string; isCorrect: boolean;
    difficulty: number; timeTakenMs?: number
  }) => ipcRenderer.invoke(IPC.QUIZ_ANSWER, payload),

  // Free explore (Phase 5)
  exploreAsk: (payload: { query: string; classNum?: number; subject?: string; topK?: number }) =>
    ipcRenderer.invoke(IPC.EXPLORE_ASK, payload),

  // Quick revision (Phase 5)
  revisionGenerate: (payload: { classNum?: number; subject?: string; chapterIndex?: number; topic?: string }) =>
    ipcRenderer.invoke(IPC.REVISION_GEN, payload),

  // Past Year Questions (P7-08)
  pyqSearch: (payload: {
    classNum: number; subject: string; query: string;
    yearFrom?: number; yearTo?: number; topK?: number
  }) => ipcRenderer.invoke(IPC.PYQ_SEARCH, payload),

  pyqAdd: (payload: {
    classNum: number; subject: string; year: number;
    question: string; answerKey?: string; marks?: number; questionType?: string
  }) => ipcRenderer.invoke(IPC.PYQ_ADD, payload),

  // Servam model availability check
  checkServamStatus: () => ipcRenderer.invoke(IPC.SERVAM_STATUS),

  // NCERT Exercise Solver — Socratic teaching method
  solveExercise: (payload: {
    question:       string
    subject:        string
    classNum:       number
    hintLevel:      number   // 0=Socratic, 1=guided, 2=answer
    studentAnswer?: string
    history?:       { role: string; content: string }[]
    chapterIndex?:  number
    language?:      string
    professorName?: string
  }) => ipcRenderer.invoke(IPC.EXERCISE_SOLVE, payload),

  // PDF Reader
  pdfLoad: (payload: { source: string; subject?: string }) => ipcRenderer.invoke(IPC.PDF_LOAD, payload),
  pdfExplain: (payload: {
    topicTitle:    string
    topicContent:  string
    subject?:      string
    language?:     string
    professorName?: string
  }) => ipcRenderer.invoke(IPC.PDF_EXPLAIN, payload),

  // AI Chat — context-aware conversational AI across all pages
  aiChat: (payload: {
    message:       string
    context?:      Record<string, unknown>
    history?:      { role: string; content: string }[]
    professorName?: string
    studentName?:  string
    classNum?:     number
    language?:     string
  }) => ipcRenderer.invoke(IPC.AI_CHAT, payload),

  // AI Greet — dynamic AI-generated greeting
  aiGreet: (payload: {
    studentName?:   string
    professorName?: string
    classNum?:      number
    subjects?:      string[]
    language?:      string
    timeOfDay?:     string
    returningUser?: boolean
  }) => ipcRenderer.invoke(IPC.AI_GREET, payload),

  // Remediation — adaptive re-teaching when student is stuck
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
  }) => ipcRenderer.invoke(IPC.REMEDIATE, payload),

  // Usage Tracking — daily API usage, context budget, chapter count
  usageSummary: () => ipcRenderer.invoke(IPC.USAGE_SUMMARY),
  usageContext: () => ipcRenderer.invoke(IPC.USAGE_CONTEXT),
  usageTrackChapter: (payload: {
    classNum: number; subject: string; chapterIndex: number
  }) => ipcRenderer.invoke(IPC.USAGE_TRACK_CH, payload),

  // LLM Models — list available local + cloud models
  llmModels: () => ipcRenderer.invoke(IPC.LLM_MODELS),

  // Data Management — cache, progress, disk usage
  dataStatus: () => ipcRenderer.invoke(IPC.DATA_STATUS),
  dataClearCache: () => ipcRenderer.invoke(IPC.DATA_CLEAR_CACHE),
  dataExportProgress: () => ipcRenderer.invoke(IPC.DATA_EXPORT),
  dataResetProgress: (confirm: string) =>
    ipcRenderer.invoke(IPC.DATA_RESET, { confirm }),

  // Lesson Preview — instant textbook content from ChromaDB (no LLM)
  lessonPreview: (payload: {
    classNum: number; subject: string; chapterIndex: number; chapterTitle?: string
  }) => ipcRenderer.invoke(IPC.LESSON_PREVIEW, payload),

  // TTS Stop — interrupt speech
  ttsStop: () => ipcRenderer.invoke('tts:stop'),

  // Navigation (fired from native Electron menu → main → renderer)
  onNavigate: (cb: (route: string) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, route: string) => cb(route)
    ipcRenderer.on(IPC.NAVIGATE_TO, handler)
    return () => ipcRenderer.removeListener(IPC.NAVIGATE_TO, handler)
  },

  // Reset profile (fired from native Electron menu → main → renderer)
  onResetProfile: (cb: () => void) => {
    const handler = () => cb()
    ipcRenderer.on('eduvex:reset-profile', handler)
    return () => ipcRenderer.removeListener('eduvex:reset-profile', handler)
  },
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('eduvex', eduvexAPI)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore
  window.electron = electronAPI
  // @ts-ignore
  window.eduvex = eduvexAPI
}
