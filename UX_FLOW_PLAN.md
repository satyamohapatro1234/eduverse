# EduVex — Comprehensive UX Flow Plan

> Every page, process flow, protocol, and user interaction — documented.

---

## 1. Application Architecture Overview

```
┌──────────────────────────────────────────────────────────────────┐
│                     EduVex Desktop App                           │
│  Electron 28 + React 18 + TypeScript + Python FastAPI Backend    │
├──────────────────────────────────────────────────────────────────┤
│  Frontend: Vite + React Router (HashRouter)                      │
│  Backend:  FastAPI on localhost:7432 (spawned by Electron)       │
│  AI:       Ollama (local LLMs) + ChromaDB (NCERT vector store)  │
│  TTS:      Kokoro (local) + Web Speech API (fallback)           │
│  Storage:  SQLite (sessions/progress) + Zustand (UI state)      │
└──────────────────────────────────────────────────────────────────┘
```

---

## 2. Complete Page Map (16 Routes)

| Route | Page | Layout | Purpose |
|-------|------|--------|---------|
| `/` | Welcome | Fullscreen | First-time greeting, returning user redirect |
| `/onboarding/profile` | ProfileSetup | Fullscreen | Name, class (1-12), language |
| `/onboarding/professor` | NameProfessor | Fullscreen | Name the AI professor |
| `/onboarding/apikeys` | ApiKeySetup | Fullscreen | Optional API keys (Gemini/OpenAI/Anthropic) |
| `/onboarding/subjects` | SubjectSelect | Fullscreen | Choose subjects to study |
| `/onboarding/sync` | VaultSync | Fullscreen | Download NCERT textbook data |
| `/dashboard` | Dashboard | AppShell (sidebar) | Home — subjects, chapters, quick actions |
| `/learn` | Learn | AppShell (sidebar) | Lesson delivery (idle → loading → preview → active → done) |
| `/progress` | Progress | AppShell (sidebar) | Mastery tracking, analytics |
| `/explore` | Explore | AppShell (sidebar) | Discovery & recommendations |
| `/revision` | QuickRevision | AppShell (sidebar) | Spaced repetition review |
| `/settings` | Settings | AppShell (sidebar) | Language, theme, professor name, vault |
| `/about` | About | Fullscreen | Credits, licenses, profile reset |
| `/pdf-lesson` | PDFLesson | Fullscreen | Upload external PDF for Vex to explain |
| `*` | Redirect | — | Catch-all → `/` |

---

## 3. User Journey Flows

### 3.1 First-Time User Flow

```
Welcome (/) ──→ ProfileSetup ──→ NameProfessor ──→ ApiKeySetup
                 Step 1/5           Step 2/5          Step 3/5
                 Name               Professor         API Keys
                 Class 1-12         Name (default     (optional,
                 Language            "Vex")            skip OK)
                     │                   │                │
                     └───────────────────┴────────────────┘
                                         │
                                         ▼
                SubjectSelect ──→ VaultSync ──→ Dashboard
                 Step 4/5          Step 5/5      (main app)
                 Pick subjects     Download       Ready!
                 (multi-select)    NCERT data
```

**Data collected during onboarding:**
- **Step 1**: Student name, class number (1-12), language (en/hi/ta/te)
- **Step 2**: AI professor name (default "Vex")
- **Step 3**: API keys for cloud LLMs (optional — app works fully offline)
- **Step 4**: Subjects to study (from NCERT manifest for chosen class)
- **Step 5**: NCERT vault sync (downloads textbook content to ChromaDB)

**State persisted**: `studentStore` (Zustand + localStorage: `eduvex-student`)

### 3.2 Returning User Flow

```
Welcome (/) ──→ [onboardingDone?] ──→ Dashboard (/)
                     │
                     ├─ Yes → Dashboard (instant redirect)
                     └─ No  → Onboarding flow (3.1)
```

### 3.3 Lesson Flow (Core Learning Experience)

```
Dashboard
  │
  ├─ Click subject card → Chapter panel opens
  │     │
  │     └─ Click chapter → /learn (with route state)
  │                           │
  │                           ▼
  │                     Learn Page (auto-starts)
  │
  ├─ "Continue Last Lesson" → /learn (with saved state)
  │
  └─ "Start New Lesson" → Scrolls to subject grid
```

**Learn Page State Machine:**

```
         ┌──────────────────────────────────────────────────────┐
         │                    LEARN PAGE                         │
         │                                                       │
         │  ┌─────┐   auto    ┌─────────┐  preview   ┌────────┐│
         │  │IDLE │──start──→│ LOADING  │──arrive──→│PREVIEW ││
         │  │     │←─cancel──│  (SSE)   │           │(read   ││
         │  └──┬──┘          └────┬─────┘           │textbk) ││
         │     │                  │                  └───┬────┘│
         │     │              error/timeout               │     │
         │     │                  │              lesson ready   │
         │     ▼                  ▼                  │     │
         │  Dashboard          IDLE                  ▼     │
         │  (navigate)        (reset)           ┌────────┐│
         │                                      │ ACTIVE ││
         │                                      │(lesson)││
         │                                      └───┬────┘│
         │                                     done │     │
         │                                          ▼     │
         │                                      ┌──────┐  │
         │                                      │ DONE │  │
         │                                      └──┬───┘  │
         │                                         │      │
         │                                    Dashboard   │
         └──────────────────────────────────────────────────┘
```

**Loading Phase Detail (SSE Progressive Pipeline):**

```
0%  ── Starting Vex…
5%  ── Checking lesson cache
8%  ── Checking previous sessions (lessonResume IPC, 10s timeout)
10% ── Connecting to AI backend
15% ── Querying NCERT vault
18% ── Preview arrives → transitions to PREVIEW state
     (Student reads textbook while AI generates in background)
35% ── LLM call 1/3: Lesson structure generation (75s timeout)
50% ── Extracting lesson steps
55% ── steps_raw arrives (base lesson ready)
60% ── LLM call 2/3: Teacher personality rewrite (60s timeout)
75% ── steps_enhanced arrives
78% ── LLM call 3/3: Skill enrichment (45s timeout per step)
92% ── steps_final arrives
100% ─ Done! → transitions to ACTIVE state
```

**Active Lesson Phase:**
- Left panel (35%): AI avatar with speech bubble, lesson progress
- Right panel (65%): Lesson content, step navigation, visualization
- Step types: `explain` | `visualize` | `interact` | `quiz` | `summary`
- Each step has: content text, optional visualization, optional skill_note
- Quiz steps: MCQ with adaptive difficulty (easy/medium/hard)
- Doubt system: Student can ask questions anytime (float button)
- TTS: Kokoro backend + Web Speech API fallback
- Note-taking: Auto-triggers on key concept steps
- Exercise panel: Practice problems

### 3.4 Profile Management Flow

```
Settings
  │
  ├─ Language: Change anytime (8 languages)
  ├─ Theme: Dark / AMOLED / Young Learner
  ├─ Professor Name: Change anytime
  ├─ Class: LOCKED after onboarding
  │     └─ "Reset from About page"
  │              │
  │              ▼
  │         About Page
  │           │
  │           └─ "Reset Profile & Change Class"
  │                 │
  │                 └─ Confirm → Clears studentStore → Welcome (/)
  │                              (lesson progress in DB preserved)
  │
  └─ Vault Manager: Re-download/manage NCERT data
```

---

## 4. Data Stores & Persistence

### 4.1 studentStore (Persisted — survives app restart)
```typescript
{
  id: number | null,          // SQLite student row ID
  name: string,               // Student's name
  classNum: number,            // Class 1-12 (locked after onboarding)
  language: 'en'|'hi'|'ta'|'te',
  subjects: string[],          // Enrolled subjects
  onboardingDone: boolean,     // Gate for main app access
  professorName: string,       // AI professor name (default "Vex")
  lastLesson: LastLesson|null  // For "Continue Last Lesson" card
}
```

### 4.2 lessonStore (Ephemeral — resets on app restart)
```typescript
{
  status: LessonStatus,        // idle|loading|preview|active|paused|doubt|done
  subject: string,
  chapterTitle: string,
  steps: LessonStep[],         // The actual lesson content
  currentStepIndex: number,
  transcript: Message[],       // Chat history
  loadingProgress: number,     // 0-100
  loadingStage: string,        // Human-readable stage label
  textbookPreview: string,     // Raw textbook content for preview mode
  previewReady: boolean,
  quizDifficulty: 1|2|3,       // Adaptive quiz difficulty
  consecutiveCorrect: number,
  consecutiveWrong: number,
  frozen: boolean              // Freeze lesson for review
}
```

### 4.3 settingsStore (Persisted)
```typescript
{
  theme: 'dark'|'light',
  ttsEnabled: boolean, ttsEngine, ttsVoice, ttsSpeed, ttsVolume,
  autoAdvance: boolean, stepDelay: number,
  showSubtitles: boolean, language, soundEnabled
}
```

### 4.4 SQLite (via Electron IPC)
- `students` — Student profiles
- `sessions` — Lesson sessions (resume tracking)
- `quiz_answers` — Quiz response history
- `mastery` — Bayesian Knowledge Tracing per topic

---

## 5. Backend API Protocols

### 5.1 Lesson Generation (SSE Streaming)
```
POST /lesson/generate-stream
Body: { class_num, subject, chapter_index, chapter_title }
Response: Server-Sent Events (SSE)

Events:
  data: {"type":"progress", "progress":15, "stage":"Querying NCERT vault…"}
  data: {"type":"preview", "preview_text":"...", "progress":18}
  data: {"type":"steps_raw", "steps":[...], "progress":55}
  data: {"type":"steps_enhanced", "steps":[...], "progress":75}
  data: {"type":"steps_final", "steps":[...], "progress":92}
  data: {"type":"done", "ok":true, "lesson":{...}, "progress":100}
```

### 5.2 Lesson Preview (Instant, No LLM)
```
POST /lesson/preview
Body: { class_num, subject, chapter_index, chapter_title }
Response: { ok, preview_text, chapter_title, chunks_count }
Latency: <2 seconds
```

### 5.3 Health & Status
```
GET /health → { status: "ok", python, ollama, chroma }
GET /data/status → { db_path, chroma, cache, models }
```

### 5.4 Timeout Architecture
```
┌─────────────────────────────────────────────────┐
│ Timeout Hierarchy (outermost → innermost)       │
├─────────────────────────────────────────────────┤
│ Frontend wall-clock:   180 seconds              │
│ SSE per-event timeout: 90 seconds               │
│ LLM call 1 (lesson):  75 seconds               │
│ LLM call 2 (teacher): 60 seconds               │
│ LLM call 3 (skill):   45 seconds per step      │
│ lessonResume IPC:      10 seconds               │
│ IPC fallback:          90 seconds               │
└─────────────────────────────────────────────────┘
```

---

## 6. Component Architecture

### 6.1 Layout
```
AppShell
  ├── Titlebar (custom frameless window bar)
  ├── Sidebar (icon nav: Home, Learn, Progress, Explore, Revision, Settings)
  ├── Outlet (current page)
  └── AIChatPanel (floating, available on all AppShell pages)
```

### 6.2 Lesson Components
```
Learn.tsx (page)
  ├── AvatarView (3D/2D AI character)
  ├── SpeechBubble (what Vex is saying)
  ├── WorkspacePanel (visualizations: p5.js, GeoGebra, Desmos, etc.)
  ├── AgentProgressSidebar (floating pill showing AI pipeline progress)
  ├── DoubtButton (floating, opens doubt input)
  ├── NotePanel (auto-triggered note-taking)
  ├── ExercisePanel (practice problems)
  └── WalkthroughTip (first-time hints)
```

### 6.3 TTS System
```
useTTSQueue (hook)
  ├── Paragraph-level playback
  ├── Kokoro backend (primary) → Web Speech API (fallback)
  ├── VAD barge-in (AudioContext + AnalyserNode)
  └── Controls: speak, pause, resume, skip, skipAll, stop
```

---

## 7. Navigation Map

```
                           ┌── Progress (/progress)
                           │
Welcome → Onboarding → Dashboard ──── Learn (/learn)
                           │           │
                           ├── Explore  ├── Doubt system
                           │           ├── Quiz (adaptive)
                           ├── Revision├── Visualization
                           │           └── Notes & Exercises
                           ├── Settings
                           │     └── About (/about)
                           │           └── Reset Profile → Welcome
                           └── PDF Lesson (/pdf-lesson)
```

**Sidebar navigation** (always visible in AppShell):
- 🏠 Home → `/dashboard`
- 📖 Learn → `/learn`
- 📊 Progress → `/progress`
- ⭐ Explore → `/explore`
- 🔄 Revision → `/revision`
- ⚙️ Settings → `/settings`

**Non-sidebar pages** (reached via buttons):
- `/about` — from Settings "View credits" button
- `/pdf-lesson` — from Dashboard "Read PDF" card

---

## 8. Error Handling & Recovery

| Scenario | Behavior |
|----------|----------|
| SSE fetch fails | Falls back to IPC `startLesson` (90s timeout) |
| All LLM calls timeout | Fallback lesson generated from templates |
| `lessonResume` hangs | 10-second timeout, continue without resume |
| Ollama not running | Health check warns, lessons use fallback |
| ChromaDB empty | Placeholder preview, LLM generates from knowledge |
| User cancels during loading | AbortController signals SSE, store resets, → Dashboard |
| Backend unreachable | Offline banner in AppShell, graceful degradation |
| Profile needs reset | About page → "Reset Profile" → back to onboarding |

---

## 9. The Learning Experience (What Students See)

### Phase 1: Choose What to Learn
1. Dashboard shows enrolled subjects as cards with progress
2. Click a subject → chapter list slides in from right
3. Click a chapter → navigates to Learn page

### Phase 2: Textbook Preview (0-20 seconds)
1. While AI generates the lesson, student reads the actual NCERT textbook content
2. Vex (AI professor) reads paragraphs aloud with TTS
3. Paragraphs highlight as they're read
4. Student can click any paragraph to jump
5. Voice barge-in: student speaks → Vex pauses → listens → resumes

### Phase 3: Interactive Lesson (2-5 minutes per step)
1. **Explain** steps: Vex explains with analogies, real-world connections
2. **Visualize** steps: Interactive visualization (p5.js/GeoGebra/Desmos/3D)
3. **Quiz** steps: MCQ with adaptive difficulty, immediate feedback
4. **Summary** steps: Key takeaways, revision notes
5. Each step can have a "skill_note" — subject-specific enrichment

### Phase 4: Completion
1. "Lesson complete!" card
2. Progress saved to mastery tracking (BKT)
3. "Back to Dashboard" button
4. Dashboard "Continue Last Lesson" card available for next session

---

## 10. Model Routing (3-Tier LLM System)

| Task | Model | Why |
|------|-------|-----|
| Lesson generation | granite3.2-vision:2b | Fast, good at structured JSON |
| Teacher rewrite | granite3.2-vision:2b | Warm, engaging explanations |
| Math enrichment | llama3.2:3b | Strong at mathematical reasoning |
| Code generation | qwen2.5-coder:3b | Best at code tasks |
| General doubts | granite3.2-vision:2b | Quick, conversational |
| Math doubts | llama3.2:3b | Accurate math solutions |

All models run locally via Ollama — no internet required for lessons.

---

## 11. Known Limitations & Future Work

1. **Class locked after onboarding** — by design (protects progress data). Reset via About page.
2. **Lesson state not persisted** — if app closes during lesson, must regenerate (session resume saves step index only).
3. **Single student** — no multi-user switching (family/shared laptop scenario).
4. **Language support** — UI is English-only currently; language setting affects TTS voice and backend prompts.
5. **Offline-first** — all core features work without internet. Cloud API keys are optional extras.
