<div align="center">

<h1>🎓 EduVex</h1>
<h3>AI-Powered NCERT Tutor for Indian Students — Class 1–12 CBSE</h3>

<p>
  <img src="https://img.shields.io/badge/Platform-Electron-47848F?style=for-the-badge&logo=electron&logoColor=white" />
  <img src="https://img.shields.io/badge/Frontend-React%2019%20%2B%20TypeScript-61DAFB?style=for-the-badge&logo=react&logoColor=black" />
  <img src="https://img.shields.io/badge/Backend-Python%20FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white" />
  <img src="https://img.shields.io/badge/AI-Ollama%20%2B%20Cloud%20LLM-8B5CF6?style=for-the-badge" />
  <img src="https://img.shields.io/badge/Offline-First-22c55e?style=for-the-badge" />
</p>

<p>
  <strong>EduVex</strong> is a fully offline-capable, AI-powered desktop learning app that teaches every NCERT subject to every Indian student — in their own language, at their own pace, like a personal tutor sitting right beside them.
</p>

</div>

---

## Table of Contents

1. [What is EduVex?](#1-what-is-eduvex)
2. [App Architecture](#2-app-architecture)
3. [Features Implemented](#3-features-implemented)
4. [Installation & Setup](#4-installation--setup)
   - [Prerequisites](#prerequisites)
   - [Frontend Setup](#frontend-setup-electron--react)
   - [Backend Setup](#backend-setup-python-fastapi)
   - [Running in Development](#running-in-development)
   - [Building for Production](#building-for-production)
5. [Configuration (API Keys)](#5-configuration-api-keys)
6. [Tech Stack](#6-tech-stack)
7. [Project Structure](#7-project-structure)
8. [What We Have Achieved](#8-what-we-have-achieved)
9. [Vision & Roadmap](#9-vision--roadmap)
10. [Contributing](#10-contributing)
11. [License](#11-license)

---

## 1. What is EduVex?

EduVex is a **cross-platform desktop application** (Windows, macOS, Linux) that acts as an intelligent AI tutor for CBSE students from Class 1 to Class 12. It combines:

- **NCERT Vault** — All official NCERT textbooks, parsed and indexed locally into a vector database (ChromaDB) so the AI always gives textbook-accurate answers.
- **Fully Offline AI** — Runs entirely on-device using [Ollama](https://ollama.com/) with models like `granite3.2-vision:2b`, `llama3.2:3b`, and `qwen2.5-coder:3b` — no internet required.
- **Optional Cloud AI** — Optionally routes to Gemini or Claude when a higher-quality answer is needed and the user has an API key.
- **Indian Language First** — Full multi-language teaching in English, Hindi, Tamil, Telugu, Kannada, Marathi, Bengali, and Odia — with Servam 3B for Indian-language LLM responses.
- **Intelligent Multi-Agent Pipeline** — A full agent system handles lessons, doubt resolution, quizzes, diagram generation, code execution/visualization, and adaptive remediation.

Built offline-first and designed to scale globally — EduVex is being expanded to support curricula from around the world, bringing the same quality of personalised AI tutoring to every student regardless of geography, income, or internet access.

---

## 2. App Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                       EduVex Desktop App                            │
│                                                                     │
│   Electron 39 (main process)                                        │
│   ├── Native window, menus, auto-updater, tray                     │
│   ├── Spawns Python FastAPI backend on localhost:7432               │
│   ├── Auto-starts Ollama local LLM server (if not running)         │
│   ├── SQLite DB via better-sqlite3 (sessions, progress, profiles)  │
│   └── Secure API key storage via OS keychain (keytar)              │
│                                                                     │
│   React 19 + TypeScript (renderer — HashRouter)                    │
│   ├── 14 pages: Onboarding flow → Dashboard → Learn → Progress...  │
│   ├── Zustand global state management                               │
│   ├── Framer Motion animations                                      │
│   ├── Mafs (interactive math charts) + Three.js (3D scenes)       │
│   └── Excalidraw (collaborative whiteboard workspace)               │
│                                                                     │
│   Python FastAPI Backend (port 7432)                               │
│   ├── LLM Router: local Ollama → cloud LLM → Servam 3B            │
│   ├── NCERT Vault: ChromaDB vector store + PyMuPDF parser          │
│   ├── AI Agents: Teacher, Director, Doubt Engine, Quiz Generator   │
│   ├── OpenClaw Agent: code execution + p5.js visualization         │
│   ├── Kokoro TTS: neural local text-to-speech engine               │
│   ├── Manim Worker: mathematical animation rendering                │
│   └── Bayesian Mastery Tracker: per-chapter knowledge model        │
└─────────────────────────────────────────────────────────────────────┘
```

**IPC communication**: All renderer ↔ main communication flows through typed Electron IPC channels defined in `src/shared/ipc-types.ts` (single source of truth — 60+ channels). The Python backend communicates with the Electron main process via HTTP on `localhost:7432`.

---

## 3. Features Implemented

### 🚀 Onboarding Flow
- **Welcome screen** — detects returning vs. first-time user and auto-redirects
- **Profile setup** — student name, class (1–12), preferred interface language
- **Professor naming** — students name their AI tutor (default: "Vex")
- **API key setup** — optional Gemini / Anthropic / OpenAI key entry, stored in OS keychain (never written to disk)
- **Subject selection** — picks from NCERT subjects specific to the chosen class
- **NCERT Vault Sync** — downloads and indexes all NCERT PDFs into a local ChromaDB vector store

### 📖 AI Lesson Delivery
- End-to-end lesson lifecycle: **idle → loading → preview → active → paused → done**
- **Director agent** generates a structured, NCERT-aligned lesson plan using RAG over the vault
- **Teacher agent** rewrites dry NCERT content into warm, conversational, Socratic lessons — available in 8 Indian languages
- Step-by-step pacing controlled by the student
- **Session persistence** — fully resumes where the student left off after closing the app
- Real-time **Text-to-Speech** via Kokoro (local neural TTS) with Web Speech API fallback

### 🤔 Doubt Resolution Engine
- **6 doubt types** auto-classified by an LLM:
  - **A — Conceptual**: student doesn't understand the core idea
  - **B — Step Zoom**: lost at a specific derivation step
  - **C — Example Request**: wants a worked example
  - **D — Prerequisite Gap**: missing foundational knowledge
  - **E — Curiosity**: wants to explore beyond the textbook
  - **F — Debate/Disagree**: challenges the AI's explanation
- **4 escalating strategies** per doubt, with automatic escalation to cloud LLM on the 4th attempt
- All doubt attempts persisted to SQLite for analytics

### 🧠 Quiz System
- Auto-generated quizzes per lesson step and per chapter
- 3 difficulty levels, optional hints, per-question time tracking
- Quiz history stored in SQLite with accuracy and speed analytics

### 🎨 OpenClaw — Code Execution & Visualization Agent
- AutoGen-powered multi-tool agent framework (up to 5 tool-call iterations per task)
- **Sandboxed Python execution** — dangerous modules blocked at AST level (`os`, `sys`, `subprocess`, `requests`, `pickle`, etc.)
- **Interactive p5.js canvas visualizations** — the AI generates live, animated sketches for any math or science concept (pendulums, waves, orbital mechanics, cell division, and more)
- **Manim animation rendering** for mathematical diagrams and proofs
- **Diagram generation** for flowcharts and concept maps
- Two IPC endpoints: `openclaw:run` (action dispatch) and `openclaw:agent` (full AutoGen agentic mode)

### 📈 Progress & Mastery Tracking
- **Bayesian mastery scoring** (0.0–1.0) per chapter, updated after every quiz attempt
- Visual dashboard with mastery heatmaps, study streaks, and time analytics
- **Adaptive Remediation** — detects chapters below mastery threshold and automatically schedules re-teaching with a fresh approach
- Full progress export as JSON

### 🔁 Quick Revision
- AI-generated spaced-repetition review sessions for previously studied chapters
- Adaptive difficulty based on mastery scores

### 🔍 Explore Page
- Free-form AI question-answering beyond the current lesson
- Past Year Questions (PYQ) search for board exam preparation

### 📄 PDF Lesson Mode
- Upload any external PDF (notes, reference books, newspaper clippings)
- Vex parses and teaches from it page-by-page, just like a real lesson

### ✏️ NCERT Exercise Solver
- Socratic guided solving for every NCERT textbook question — leads the student to the answer without giving it away directly

### ⚙️ Settings & Data Management
- Switch language, rename professor, re-sync vault
- Clear lesson cache, export progress as JSON, or reset progress (with confirmation)
- Real-time disk usage stats per component (vault, chroma, SQLite)

### 🌐 LLM Routing — 3-Tier Strategy

| Priority | Condition | Model Used |
|----------|-----------|------------|
| 1 | Code / programming task | `qwen2.5-coder:3b` (local Ollama) |
| 2 | Internet available + cloud API key set | Gemini Flash / Claude Haiku (cloud) |
| 3 | Indian regional language + Servam installed | `servam:3b` (local Ollama) |
| 4 | Math / STEM reasoning task | `llama3.2:3b` (local Ollama) |
| 5 | Fallback (anything else) | `granite3.2-vision:2b` (local Ollama) |

The router caches network availability and model detection for 60 seconds to avoid latency on every call.

### 🗣️ Indian Language Support

| Language | Code | Teaching support |
|----------|------|-----------------|
| English | `en` | ✅ Full |
| Hindi | `hi` | ✅ Full (Servam 3B) |
| Tamil | `ta` | ✅ Full |
| Telugu | `te` | ✅ Full |
| Kannada | `kn` | ✅ Full |
| Marathi | `mr` | ✅ Full |
| Bengali | `bn` | ✅ Full |
| Odia | `or` | ✅ Best-effort |

---

## 4. Installation & Setup

### Prerequisites

| Tool | Minimum Version | Purpose |
|------|-----------------|---------|
| [Node.js](https://nodejs.org/) | 20 LTS | Electron + React build toolchain |
| [Python](https://www.python.org/downloads/) | 3.10 | FastAPI AI backend |
| [Ollama](https://ollama.com/download) | Latest | Local LLM inference server |
| Git | Any | Clone the repository |

### Frontend Setup (Electron + React)

```bash
# 1. Clone the repository
git clone https://github.com/satyamohapatro1234/eduverse.git
cd eduverse

# 2. Install all Node.js dependencies
npm install
```

### Backend Setup (Python FastAPI)

```bash
# Navigate to the Python backend directory
cd python

# Create an isolated virtual environment (strongly recommended)
python -m venv .venv

# Activate the virtual environment
# On Windows:
.venv\Scripts\activate
# On macOS / Linux:
source .venv/bin/activate

# Install all Python dependencies
pip install -r requirements.txt
```

### Pull Required Ollama Models

Ollama must be running and the models must be downloaded before starting the app:

```bash
# Start Ollama server (if not already running as a system service)
ollama serve

# Pull the default models used by EduVex's LLM router
ollama pull granite3.2-vision:2b   # Primary general-purpose model (default fallback)
ollama pull llama3.2:3b            # Math & STEM reasoning
ollama pull qwen2.5-coder:3b       # Code and programming tasks

# Optional: Indian regional language support
ollama pull servam:3b
```

> **Tip**: EduVex will automatically try to start Ollama when it launches if Ollama is not already running on `localhost:11434`. If it fails to start automatically, run `ollama serve` in a terminal first.

### Running in Development

From the **project root** directory:

```bash
npm run dev
```

This single command will:
1. Build the Electron main process and preload scripts (via electron-vite)
2. Start the Vite dev server for the React renderer (hot-reload on `localhost:5173`)
3. Launch the Electron window
4. Automatically spawn the Python FastAPI backend on `http://localhost:7432`

### Building for Production

```bash
# Windows — produces an NSIS installer in output/
npm run build:win

# macOS — produces a DMG for Intel + Apple Silicon
npm run build:mac

# Linux — produces AppImage + .deb packages
npm run build:linux
```

The packaged app includes the Python backend as a bundled resource — students do not need Python installed separately.

---

## 5. Configuration (API Keys)

> ⚠️ **Never commit API keys.** Both `.env` files are listed in `.gitignore` and will never be pushed.

EduVex works **fully offline** without any API keys using local Ollama models. To enable optional cloud LLM responses for better quality:

**Method 1 — In the App (recommended)**
1. Launch EduVex
2. During onboarding, fill in API keys on the "API Keys" step (or go to **Settings → API Keys** later)
3. Keys are stored securely in the **OS keychain** (Windows Credential Manager, macOS Keychain, libsecret on Linux) — never written to any file

**Method 2 — For Backend Development**
```bash
# Copy the example and fill in your keys
cp python/.env.example python/.env
```

Supported cloud providers:
- **Google Gemini** — [aistudio.google.com](https://aistudio.google.com/) (free tier available)
- **Anthropic Claude** — [console.anthropic.com](https://console.anthropic.com/)
- **OpenAI** — [platform.openai.com](https://platform.openai.com/)

---

## 6. Tech Stack

### Frontend & Desktop

| Package | Version | Role |
|---------|---------|------|
| Electron | 39 | Desktop shell, native OS bridge |
| React | 19 | UI framework |
| TypeScript | 5.9 | Type safety across all layers |
| Vite + electron-vite | 7 / 5 | Build tooling & hot reload |
| React Router | v7 | Client-side routing (HashRouter) |
| Zustand | 5 | Global state management |
| Framer Motion | 12 | Page transitions & animations |
| Tailwind CSS | 4 | Utility-first styling |
| Mafs | 0.21 | Interactive math visualizations |
| Three.js + R3F | 0.183 | 3D rendering scenes |
| Excalidraw | 0.18 | Interactive whiteboard workspace |
| Lucide React | 0.575 | Icon library |
| better-sqlite3 | 12 | Local SQLite database (sync API) |
| keytar | 7 | OS keychain for API key storage |
| electron-updater | 6 | Auto-update support |

### Backend & AI

| Package | Role |
|---------|------|
| FastAPI + Uvicorn | REST API server (async) |
| LiteLLM | Unified LLM client — Ollama + cloud providers |
| ChromaDB | Local vector database for NCERT RAG |
| sentence-transformers | Text embeddings (`all-MiniLM-L6-v2`) |
| PyMuPDF (fitz) | NCERT PDF parsing and extraction |
| Kokoro | Local neural TTS engine (fully offline) |
| autogen-agentchat | Multi-agent AI framework (OpenClaw) |
| httpx / aiohttp | Async HTTP clients |
| python-dotenv | Environment configuration |

---

## 7. Project Structure

```
eduverse/
├── src/
│   ├── main/                      # Electron main process (Node.js)
│   │   ├── index.ts               # Entry point — window, native menu, Python/Ollama spawn
│   │   ├── ipc-handlers.ts        # All 60+ IPC channel implementations
│   │   └── db/
│   │       ├── db-client.ts       # SQLite connection & schema migration runner
│   │       └── schema.sql         # students, sessions, progress, quiz_attempts schema
│   ├── preload/                   # Context bridge — exposes safe IPC API to renderer
│   ├── renderer/
│   │   └── src/
│   │       ├── App.tsx            # Router, NavigationBridge, profile reset listener
│   │       ├── pages/
│   │       │   ├── Onboarding/    # Welcome, ProfileSetup, NameProfessor,
│   │       │   │                  #   ApiKeySetup, SubjectSelect, VaultSync
│   │       │   ├── Dashboard.tsx  # Home — subjects, chapters, quick actions
│   │       │   ├── Learn.tsx      # Core AI lesson delivery experience
│   │       │   ├── Progress.tsx   # Mastery charts, session analytics
│   │       │   ├── Explore.tsx    # Free-form AI Q&A + PYQ search
│   │       │   ├── QuickRevision.tsx  # Spaced repetition review
│   │       │   ├── PDFLesson.tsx  # Upload & learn from external PDFs
│   │       │   └── Settings.tsx   # Language, vault, data management
│   │       ├── components/
│   │       │   ├── layout/        # AppShell — 3-panel sidebar layout
│   │       │   ├── lesson/        # Lesson step renderer, TTS controls, chat UI
│   │       │   ├── progress/      # Mastery heatmaps, streak calendar
│   │       │   ├── vault/         # Vault download progress UI
│   │       │   ├── workspace/     # Whiteboard, code runner, diagram viewer
│   │       │   ├── avatar/        # Vex AI avatar animations
│   │       │   └── ui/            # Buttons, modals, badges, inputs
│   │       ├── store/             # Zustand stores (student, lesson, UI state)
│   │       └── hooks/             # Custom React hooks
│   └── shared/
│       ├── ipc-types.ts           # All IPC channel name constants (typed)
│       ├── mastery-tracker.ts     # Bayesian mastery update function
│       └── ncert-manifest.ts      # Full NCERT subject/chapter map for classes 1–12
│
├── python/                        # Python FastAPI AI backend
│   ├── main.py                    # FastAPI app — routes, lifespan, CORS
│   ├── llm_router.py              # 3-tier LLM routing with caching
│   ├── ingest_vault.py            # NCERT PDF → ChromaDB ingestion pipeline
│   ├── requirements.txt           # Python dependencies
│   ├── agents/
│   │   ├── teacher.py             # Lesson personalizer (8 Indian languages)
│   │   ├── director.py            # Lesson plan generator (RAG + NCERT)
│   │   ├── doubt_engine.py        # 6-type doubt classifier + 4-strategy resolver
│   │   ├── quiz_generator.py      # Adaptive quiz generation
│   │   ├── openclaw.py            # Code execution + p5.js visualization (AutoGen)
│   │   ├── diagram_agent.py       # AI diagram / flowchart generation
│   │   ├── pdf_reader.py          # External PDF lesson agent
│   │   ├── exercise_solver.py     # Socratic NCERT exercise guidance
│   │   ├── remediation_agent.py   # Adaptive re-teaching on weak chapters
│   │   ├── skill_agents.py        # Subject-specific skill tutors
│   │   └── orchestrator.py        # Top-level multi-agent coordinator
│   └── engine/
│       ├── kokoro_tts.py          # Local Kokoro TTS integration
│       ├── manim_worker.py        # Manim animation rendering
│       ├── mastery.py             # Bayesian mastery model (backend)
│       └── usage_tracker.py       # Daily LLM usage & model statistics
│
├── resources/                     # App icons (PNG, ICO, ICNS)
├── build/                         # electron-builder assets (NSIS config)
├── electron-builder.yml           # Cross-platform packaging configuration
├── electron.vite.config.ts        # Vite + Electron build config
├── package.json
└── tsconfig.json
```

---

## 8. What We Have Achieved

> As of **March 2026** — the following are fully implemented and working.

### ✅ Complete Cross-Platform Desktop App
- Electron 39 with custom native menu, Sentry error tracking, auto-updater (NSIS on Windows, DMG on macOS, AppImage/deb on Linux), and proper app icons on all platforms
- Fully typed TypeScript across every layer — Electron main, preload, React renderer, and Python type hints

### ✅ Full 5-Step Onboarding
- Guided onboarding with progress indicator
- Student profile, professor naming, optional API key entry (OS keychain), subject selection, and NCERT vault sync
- Returning-user detection (instant redirect to dashboard)
- Reset profile / change class from native menu or Settings page

### ✅ NCERT Vault (Local RAG Knowledge Base)
- Downloads official NCERT PDFs using the NCERT manifest covering all classes and subjects
- Parses with PyMuPDF, chunks, and embeds into ChromaDB using `all-MiniLM-L6-v2`
- Vault stored in Electron `userData` directory — survives app updates
- Live ingestion progress shown in the UI during the VaultSync onboarding step

### ✅ AI Lesson Engine (End-to-End)
- Director agent creates structured lesson plans grounded in NCERT RAG retrieval
- Teacher agent rewrites plans into warm Socratic lessons in 8 Indian languages with inline real-world examples
- Full lesson state machine (idle / loading / preview / active / paused / done)
- Sessions persisted to SQLite — fully resumable after closing the app
- Python backend auto-restarts up to 5 times on crash (exponential backoff: 1s, 2s, 4s, 8s, 8s)
- Ollama model warmed up at app start to eliminate first-request cold-start latency

### ✅ Text-to-Speech
- Kokoro local neural TTS — high quality, fully offline
- Web Speech API fallback when Kokoro is unavailable
- Stop/interrupt TTS during doubt or quiz steps

### ✅ Intelligent Doubt Resolution (Phase 6)
- LLM-based doubt classification into 6 types (A–F)
- 4 escalating resolution strategies (re-explain → analogy → worked example → Socratic)
- Automatic escalation to cloud LLM after 4 failed local attempts
- Complete doubt attempt history in SQLite for student analytics

### ✅ Adaptive Quiz System
- Per-lesson and per-chapter quiz generation with 3 difficulty levels
- Optional hints, time-per-question tracking
- Full quiz history with accuracy and speed analytics

### ✅ Bayesian Mastery Tracking
- Per-chapter mastery score (0.0–1.0) updated after every quiz attempt
- Visual mastery heatmaps, session analytics, study streaks on the Progress page
- Adaptive Remediation: automatically detects and re-teaches weak chapters

### ✅ OpenClaw — Visualization & Code Execution
- AutoGen `AssistantAgent` with 8 registered tool functions
- AST-level sandboxed Python execution (no `os`, `sys`, `socket`, `requests`, `pickle`, etc.)
- p5.js canvas generation: AI writes and renders animated interactive visualizations for science & math concepts (pendulums, waves, cell division, orbital mechanics, and more)
- Manim animation rendering for mathematical diagrams
- Diagram and flowchart generation for concept maps
- Both legacy action-dispatch and full agentic AutoGen modes available via IPC

### ✅ NCERT Exercise Solver
- Socratic guided problem-solving — Vex asks probing questions to lead students to answers without giving them away

### ✅ PDF Lesson Mode
- Upload external PDFs; Vex parses and teaches them as structured lesson steps
- Enriched with NCERT vault RAG context

### ✅ Past Year Questions & Explore
- PYQ search integrated into the Explore page for board exam revision
- Free-form AI question-answering on any topic

### ✅ Quick Revision
- Spaced-repetition review sessions with difficulty calibrated to Bayesian mastery score

### ✅ Full Multi-Language Teaching
- Teacher agent system prompts written natively in: English, हिन्दी, தமிழ், తెలుగు, ಕನ್ನಡ, मराठी, বাংলা, ଓଡ଼ିଆ
- Servam 3B routing integration for regional language LLM responses

### ✅ 3-Tier LLM Routing
- Smart routing with automatic fallback, 60-second cached model and network detection
- Full Servam 3B support for Indian regional languages

### ✅ Data Management Suite
- Export all progress as JSON, clear lesson cache, reset progress with confirmation
- Per-component disk usage stats (vault, chroma, SQLite)

---

## 9. Vision & Roadmap

### The Vision

> **Every student in the world deserves a brilliant personal tutor — regardless of their school, country, income, or internet connection.**

EduVex started as an NCERT-aligned AI tutor for Indian students, but the vision is far bigger: a universal, offline-first learning platform that adapts to any curriculum, any language, and any student on Earth. We are continuously adding new concepts, subjects, and teaching techniques — and plan to expand support to curricula worldwide, making world-class personalised education accessible to every learner, everywhere.

---

### Upcoming Roadmap

#### 📊 Phase 9 — Parent & Teacher Dashboard
- Weekly progress reports for parents (offline summary, no cloud account needed)
- Teacher-facing classroom dashboard — assign lessons, review quiz results, track mastery across an entire class
- Anonymised class comparison analytics

#### 🎙️ Phase 10 — Voice Input & Spoken Queries
- Speech-to-text for asking doubts verbally
- Hands-free navigation commands ("next step", "pause", "explain again")
- Regional language ASR using a local Whisper model

#### 📝 Phase 11 — Adaptive Exam Preparation Mode
- Smart mock test generator calibrated to the student's current mastery level
- Chapter-wise predicted score with targeted improvement suggestions
- Board exam countdown with auto-scheduled daily revision plans

#### 👥 Phase 12 — Collaborative Study Rooms
- Local-network study sessions: two students on the same Wi-Fi can learn together
- Shared whiteboard (Excalidraw sync) for group problem-solving
- Friend leaderboards (fully local — no cloud account needed)

#### 📱 Phase 13 — EduVex Mobile (Android)
- React Native port of the core UI
- Smaller quantized on-device model (TinyLlama / Phi-2)
- Offline chapter downloads

#### 🏫 Phase 14 — State Board Support
- Expand beyond CBSE: Maharashtra SSC, Tamil Nadu State Board, UP Board, etc.
- Modular textbook ingestion pipeline supporting any curriculum

#### 🌐 Phase 15 — Community Knowledge Packs
- Teachers can author and share "knowledge packs" (curated notes + quizzes)
- Peer validation and star-rating system
- EduVex Hub — a lightweight local package registry for distributing packs on school networks

#### 🔭 Long-Term Vision
- Hybrid live tutoring: AI + human tutors working together in the same session
- Competitive exam tracks: JEE, NEET, UPSC foundation pathways
- EduVex Server Mode — single Raspberry Pi serving an entire school computer lab offline

---

## 10. Contributing

Contributions are welcome! Here's how to get started:

```bash
# 1. Fork and clone
git clone https://github.com/satyamohapatro1234/eduverse.git
cd eduverse

# 2. Create a feature branch
git checkout -b feature/my-feature-name

# 3. Install all dependencies
npm install
cd python && pip install -r requirements.txt && cd ..

# 4. Start the dev server
npm run dev

# 5. Make your changes, then open a Pull Request
```

**Before submitting a PR:**
- Run `npm run typecheck` — must pass with zero errors
- Run `npm run lint` — must pass ESLint checks
- Ensure no `.env` files or API keys are included in your commit
- Add/update tests if you're modifying Python agent logic

**Reporting a bug?** Open a GitHub Issue with:
- Your OS and version
- Node.js version (`node -v`)
- Python version (`python --version`)
- The exact error message and steps to reproduce

---

## 11. License

This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for full details.

---

<div align="center">
  <sub>Built with ❤️ for Indian students everywhere.</sub><br/>
  <sub><em>EduVex — "Your AI tutor, always with you."</em></sub>
</div>
