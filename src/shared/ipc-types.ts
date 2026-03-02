// ─── EduVex IPC Channel Names ─────────────────────────────────────────────────
// Shared between Electron main process and React renderer.
// Import this file in BOTH layers — never hardcode channel strings.

export const IPC = {
  // ── Lesson flow ─────────────────────────────────────────────────────────────
  START_LESSON:     'lesson:start',       // renderer → main
  LESSON_EVENT:     'lesson:event',       // main → renderer (step updates)
  LESSON_STEP:      'lesson:step',        // main → renderer (current step data)
  LESSON_END:       'lesson:end',         // main → renderer
  LESSON_RESUME:    'lesson:resume',      // renderer → main
  SESSION_SAVE:     'session:save',       // renderer → main (persist session)
  SESSION_END:      'session:end',        // renderer → main (close session)

  // ── TTS / Voice ─────────────────────────────────────────────────────────────
  TTS_SPEAK:        'tts:speak',          // main → renderer (audio path + timings)
  TTS_DONE:         'tts:done',           // renderer → main
  TTS_STOP:         'tts:stop',           // renderer → main (interrupt)

  // ── Doubt system ────────────────────────────────────────────────────────────
  DOUBT_RESOLVE:    'doubt:resolve',      // renderer → main (real engine call)

  // ── OpenClaw ──────────────────────────────────────────────────────────────────
  OPENCLAW_RUN:     'openclaw:run',       // renderer → main (legacy action dispatch)
  OPENCLAW_AGENT:   'openclaw:agent',     // renderer → main (AutoGen agentic mode)
  OPENCLAW_RESULT:  'openclaw:result',    // main → renderer

  // ── Quiz ─────────────────────────────────────────────────────────────────────
  QUIZ_ANSWER:      'quiz:answer',        // renderer → main
  QUIZ_RESULT:      'quiz:result',        // main → renderer
  QUIZ_GENERATE:    'quiz:generate',      // renderer → main

  // ── Manim / Diagram / Workspace ───────────────────────────────────────────
  MANIM_RENDER:     'manim:render',       // renderer → main
  DIAGRAM_GEN:      'diagram:generate',   // renderer → main
  WORKSPACE_STATE:  'workspace:state',    // renderer → main (context bridge)

  // ── Progress / Mastery ──────────────────────────────────────────────────────
  MASTERY_UPDATE:   'progress:mastery',   // main → renderer
  PROGRESS_GET:     'progress:get',       // renderer → main
  PROGRESS_DATA:    'progress:data',      // main → renderer

  // ── Vault ────────────────────────────────────────────────────────────────────
  VAULT_DOWNLOAD:   'vault:download',     // renderer → main (start download)
  VAULT_PROGRESS:   'vault:progress',     // main → renderer (progress %)
  VAULT_STATS:      'vault:stats',        // renderer → main (poll stats)
  VAULT_INGEST:     'vault:ingest',       // renderer → main (build ChromaDB index)
  VAULT_PATH:       'vault:path',         // renderer → main (get vault folder path)
  VAULT_QUERY:      'vault:query',        // renderer → main
  VAULT_RESULT:     'vault:result',       // main → renderer

  // ── Explore / Revision ───────────────────────────────────────────────────────
  EXPLORE_ASK:      'explore:ask',        // renderer → main
  REVISION_GEN:     'revision:generate',  // renderer → main

  // ── Past Year Questions (P7-08) ───────────────────────────────────────────────
  PYQ_SEARCH:       'pyq:search',         // renderer → main
  PYQ_ADD:          'pyq:add',            // renderer → main (admin/import)

  // ── NCERT Exercise Solver ──────────────────────────────────────────────────────
  EXERCISE_SOLVE:   'exercise:solve',     // renderer → main (Socratic exercise help)

  // ── PDF Reader ───────────────────────────────────────────────────────────────
  PDF_LOAD:         'pdf:load',           // renderer → main (load + parse PDF)
  PDF_EXPLAIN:      'pdf:explain',        // renderer → main (explain one topic)

  // ── Student profile ──────────────────────────────────────────────────────────
  STUDENT_SAVE:     'student:save',       // renderer → main
  STUDENT_GET:      'student:get',        // renderer → main
  STUDENT_DATA:     'student:data',       // main → renderer

  // ── API keys ────────────────────────────────────────────────────────────────
  KEY_SAVE:         'key:save',           // renderer → main { provider, key }
  KEY_TEST:         'key:test',           // renderer → main { provider }
  KEY_TEST_RESULT:  'key:test-result',    // main → renderer { ok, error? }

  // ── Network ─────────────────────────────────────────────────────────────────
  CHECK_ONLINE:     'net:check',          // renderer → main
  ONLINE_STATUS:    'net:status',         // main → renderer { online: bool }
  // ── LLM / Model Status ────────────────────────────────────────────
  SERVAM_STATUS:    'llm:servam-status',  // renderer → main (is servam:3b installed?)

  // ── AI Chat (conversational AI across all pages) ──────────────────────────
  AI_CHAT:          'ai:chat',            // renderer → main (send message, get reply)
  AI_GREET:         'ai:greet',           // renderer → main (get AI-generated greeting)

  // ── Adaptive Remediation ──────────────────────────────────────────────────
  REMEDIATE:        'remediate',           // renderer → main (diagnose + re-teach)

  // ── Usage Tracking & Model Info ─────────────────────────────────────────────
  USAGE_SUMMARY:    'usage:summary',       // renderer → main (daily usage stats)
  USAGE_CONTEXT:    'usage:context',       // renderer → main (AI-friendly context)
  USAGE_TRACK_CH:   'usage:track-chapter', // renderer → main (record chapter studied)
  LLM_MODELS:       'llm:models',          // renderer → main (list available models)

  // ── Data Management ───────────────────────────────────────────────────────
  DATA_STATUS:      'data:status',         // renderer → main (disk usage per component)
  DATA_CLEAR_CACHE: 'data:clear-cache',    // renderer → main (clear lesson cache)
  DATA_EXPORT:      'data:export-progress', // renderer → main (export SQLite as JSON)
  DATA_RESET:       'data:reset-progress', // renderer → main (wipe progress, needs confirm)

  // ── Lesson Preview (instant textbook, no LLM) ────────────────────────────
  LESSON_PREVIEW:   'lesson:preview',      // renderer → main (ChromaDB textbook content)

  // ── Window controls ─────────────────────────────────────────────────────────
  WIN_MINIMIZE:     'win:minimize',
  WIN_MAXIMIZE:     'win:maximize',
  WIN_CLOSE:        'win:close',

  // ── App navigation (triggered by native Menu) ────────────────────────────────
  NAVIGATE_TO:      'app:navigate',       // main → renderer (route string)
} as const

export type IPCChannel = (typeof IPC)[keyof typeof IPC]

// ─── Payload Types ────────────────────────────────────────────────────────────

export interface LessonStartPayload {
  studentId: number
  classNum: number
  subject: string
  chapterIndex: number
  chapterTitle?: string
}

export interface LessonStepPayload {
  stepIndex: number
  totalSteps: number
  type: 'explain' | 'visualize' | 'interact' | 'quiz' | 'summary'
  content: string
  skill_note?: string          // Subject-specific enrichment from skill agents
  visualization?: {
    tool: 'geogebra' | 'desmos' | 'phet' | 'mafs' | 'excalidraw' | 'manim' | 'p5' | 'molecule' | 'molstar' | 'diagram'
    config: Record<string, unknown>
    molecule?: string
    pdbId?:    string
    phetSlug?: string
  }
}

export interface StudentProfile {
  id?: number
  name: string
  classNum: number       // 1–12
  language: 'en' | 'hi' | 'ta' | 'te'
  subjects: string[]
  createdAt?: string
}

export interface MasteryPayload {
  subjectId: string
  chapterIndex: number
  masteryScore: number   // 0.0 – 1.0
}

export interface DoubtPayload {
  text: string
  lessonContext: {
    subject: string
    chapterIndex: number
    stepIndex: number
    lastExplanation: string
  }
}
