import { ipcMain, BrowserWindow, app } from 'electron'
import { join } from 'path'
import { IPC } from '../shared/ipc-types'
import { db, initDb } from './db/db-client'
import { updateMastery } from '../shared/mastery-tracker'

// Lazy-load keytar (optional dependency — graceful fallback to SQLite)
async function getKeytar() {
  try { return await import('keytar') }
  catch { return null }
}

const KEYTAR_SERVICE = 'eduvex'

export function registerIpcHandlers(): void {
  // Initialize database on startup
  initDb()

  // ── Window controls ──────────────────────────────────────────────────────────
  ipcMain.on(IPC.WIN_MINIMIZE, () => {
    BrowserWindow.getFocusedWindow()?.minimize()
  })

  ipcMain.on(IPC.WIN_MAXIMIZE, () => {
    const win = BrowserWindow.getFocusedWindow()
    if (!win) return
    win.isMaximized() ? win.unmaximize() : win.maximize()
  })

  ipcMain.on(IPC.WIN_CLOSE, () => {
    BrowserWindow.getFocusedWindow()?.close()
  })

  // ── Student profile ──────────────────────────────────────────────────────────
  ipcMain.handle(IPC.STUDENT_SAVE, (_event, profile) => {
    try {
      const stmt = db.prepare(`
        INSERT INTO students (id, name, class_num, language, subjects, created_at)
        VALUES (
          COALESCE((SELECT id FROM students ORDER BY id LIMIT 1), 1),
          @name, @classNum, @language, @subjects, datetime('now')
        )
        ON CONFLICT(id) DO UPDATE SET
          name=excluded.name, class_num=excluded.class_num,
          language=excluded.language, subjects=excluded.subjects
      `)
      const result = stmt.run({
        name: profile.name,
        classNum: profile.classNum,
        language: profile.language,
        subjects: JSON.stringify(profile.subjects)
      })
      return { ok: true, id: result.lastInsertRowid }
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  ipcMain.handle(IPC.STUDENT_GET, () => {
    try {
      const row = db.prepare('SELECT * FROM students ORDER BY id DESC LIMIT 1').get()
      if (!row) return null
      const r = row as Record<string, unknown>
      return { ...r, subjects: JSON.parse(r.subjects as string || '[]') }
    } catch (err) {
      return null
    }
  })

  // ── API Keys — keytar OS keychain with SQLite fallback ───────────────────────
  ipcMain.handle(IPC.KEY_SAVE, async (_event, { provider, key }) => {
    try {
      // Primary: OS keychain via keytar
      const keytar = await getKeytar()
      if (keytar) {
        await keytar.setPassword(KEYTAR_SERVICE, provider, key)
      } else {
        // Fallback: SQLite (less secure but functional)
        db.prepare(`
          INSERT INTO api_config (provider, api_key, updated_at)
          VALUES (@provider, @key, datetime('now'))
          ON CONFLICT(provider) DO UPDATE SET api_key=excluded.api_key, updated_at=excluded.updated_at
        `).run({ provider, key })
      }
      // Also set as env var so Python backend picks it up immediately
      const envKey = `${provider.toUpperCase()}_API_KEY`
      process.env[envKey] = key
      return { ok: true }
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  ipcMain.handle(IPC.KEY_TEST, async (_event, { provider }) => {
    try {
      // Try keytar first
      const keytar = await getKeytar()
      let storedKey: string | null = null
      if (keytar) {
        storedKey = await keytar.getPassword(KEYTAR_SERVICE, provider)
      }
      // Fallback to SQLite
      if (!storedKey) {
        const row = db.prepare('SELECT api_key FROM api_config WHERE provider=?').get(provider) as { api_key: string } | undefined
        storedKey = row?.api_key ?? null
      }
      if (!storedKey) return { ok: false, error: 'No key stored' }

      // ── Actually validate the key against the provider API ───────────────────
      let testOk = false
      let testError = ''

      if (provider === 'gemini') {
        const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${storedKey}`
        const r = await globalThis.fetch(url, { signal: AbortSignal.timeout(20000) })
        testOk = r.ok
        if (!testOk) {
          interface GeminiError { error?: { message?: string } }
          const body = await r.json() as GeminiError
          testError = body?.error?.message ?? `HTTP ${r.status}`
        }
      } else if (provider === 'openai') {
        const r = await globalThis.fetch('https://api.openai.com/v1/models', {
          headers: { 'Authorization': `Bearer ${storedKey}` },
          signal: AbortSignal.timeout(20000),
        })
        testOk = r.ok
        if (!testOk) {
          interface OAIError { error?: { message?: string } }
          const body = await r.json() as OAIError
          testError = body?.error?.message ?? `HTTP ${r.status}`
        }
      } else if (provider === 'anthropic') {
        // Use /v1/messages to reliably test without listing (403 vs 401 is the key tell)
        const r = await globalThis.fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'x-api-key': storedKey,
            'anthropic-version': '2023-06-01',
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            model: 'claude-3-haiku-20240307',
            max_tokens: 1,
            messages: [{ role: 'user', content: 'hi' }],
          }),
          signal: AbortSignal.timeout(10000),
        })
        // A 401 = bad key. Anything else (200, 429, 529, etc.) = key is valid
        testOk = r.status !== 401
        if (!testOk) {
          interface ClaudeError { error?: { message?: string } }
          const body = await r.json() as ClaudeError
          testError = body?.error?.message ?? `HTTP ${r.status}`
        }
      } else {
        // Unknown provider — just trust storage
        testOk = true
      }

      if (!testOk) return { ok: false, error: testError || 'Key rejected by provider' }

      // Set env var too
      process.env[`${provider.toUpperCase()}_API_KEY`] = storedKey
      return { ok: true }
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  // ── Network check ────────────────────────────────────────────────────────────
  ipcMain.handle(IPC.CHECK_ONLINE, async () => {
    try {
      const { default: https } = await import('https')
      return await new Promise<{ online: boolean }>((resolve) => {
        const req = https.get('https://www.google.com', { timeout: 3000 }, () => {
          resolve({ online: true })
        })
        req.on('error', () => resolve({ online: false }))
        req.on('timeout', () => { req.destroy(); resolve({ online: false }) })
      })
    } catch {
      return { online: false }
    }
  })

  // ── Vault ────────────────────────────────────────────────────────────────────
  ipcMain.handle(IPC.VAULT_DOWNLOAD, async (_event, payload?: { classFilter?: number[]; subjectFilter?: string[] }) => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/vault/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          class_filter: payload?.classFilter ?? null,
          subject_filter: payload?.subjectFilter ?? null,
        }),
      })
      return await resp.json()
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  ipcMain.handle(IPC.VAULT_QUERY, async (_event, payload: {
    classNum: number; subject: string; chapterIndex?: number; query: string; topK?: number
  }) => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/vault/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          class_num: payload.classNum,
          subject: payload.subject,
          chapter_index: payload.chapterIndex ?? null,
          query: payload.query,
          top_k: payload.topK ?? 5,
        }),
      })
      return await resp.json()
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  ipcMain.handle(IPC.VAULT_STATS, async (_event, payload?: { classFilter?: number }) => {
    try {
      const param = payload?.classFilter ? `?class_filter=${payload.classFilter}` : ''
      const resp = await fetch(`http://127.0.0.1:7432/vault/stats${param}`)
      return await resp.json()
    } catch (err) {
      return { error: String(err) }
    }
  })

  // Vault ingest — build/update ChromaDB index after download
  // No short timeout — full corpus ingest (1 000+ PDFs) can take 30–90 minutes
  ipcMain.handle(IPC.VAULT_INGEST, async () => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/vault/ingest', {
        method: 'POST',
        signal: AbortSignal.timeout(7_200_000), // 2-hour ceiling
      })
      return await resp.json()
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  // Vault path — let renderer show where files are stored
  ipcMain.handle(IPC.VAULT_PATH, () => ({
    vault:  join(app.getPath('userData'), 'vault'),
    chroma: join(app.getPath('userData'), 'chroma'),
  }))

  // ── Lesson (Director RAG + LLM) ────────────────────────────────────────────
  ipcMain.handle(IPC.START_LESSON, async (_event, payload) => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/lesson/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          class_num:     payload?.classNum     ?? 9,
          subject:       payload?.subject       ?? 'Mathematics',
          chapter_index: payload?.chapterIndex  ?? 0,
          chapter_title: payload?.chapterTitle  ?? '',
        }),
      })
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
      const lesson = await resp.json()
      return { ok: true, lesson }
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  // ── TTS ──────────────────────────────────────────────────────────────────────
  ipcMain.handle(IPC.TTS_SPEAK, async (_event, payload: { text: string; voice?: string; speed?: number }) => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/tts/speak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text:  payload.text,
          voice: payload.voice  ?? 'af_heart',
          speed: payload.speed  ?? 1.0,
        }),
      })
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
      return await resp.json()   // { ok, audio_b64?, engine }
    } catch (err) {
      return { ok: false, error: String(err), engine: 'webspeech' }
    }
  })

  // ── Doubt Resolution (real engine) ─────────────────────────────────────
  ipcMain.handle(IPC.DOUBT_RESOLVE, async (_event, payload) => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/doubt/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question:      payload?.question      ?? '',
          current_step:  payload?.currentStep   ?? {},
          subject:       payload?.subject        ?? 'Mathematics',
          class_num:     payload?.classNum       ?? 9,
          chapter_index: payload?.chapterIndex   ?? 0,
          attempt:       payload?.attempt        ?? 0,
        }),
      })
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
      const result = await resp.json()

      // ── Persistent difficulty flag (Phase 6) —————————————————————
      // After 4 failed doubt attempts, flag student as needing extra help
      const attempt = payload?.attempt ?? 0
      if (attempt >= 4) {
        const studentId = payload?.studentId ?? 1
        try {
          db.prepare(`
            INSERT INTO student_preferences (student_id, persistent_difficulty, updated_at)
            VALUES (@sid, 1, datetime('now'))
            ON CONFLICT(student_id) DO UPDATE SET persistent_difficulty=1, updated_at=excluded.updated_at
          `).run({ sid: studentId })
        } catch { /* ok — may not have preferences row yet */ }
      }

      return result
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  // ── OpenClaw (p5 gen, plot gen, python exec, shell, diagram, manim) ─────
  ipcMain.handle(IPC.OPENCLAW_RUN, async (_event, payload) => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/openclaw/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action:  payload?.action  ?? 'p5',
          concept: payload?.concept ?? '',
          subject: payload?.subject ?? '',
          context: payload?.context ?? '',
          code:    payload?.code    ?? '',
          command: payload?.command ?? '',
          path:    payload?.path    ?? '',
          content: payload?.content ?? '',
          query:   payload?.query   ?? '',
          skill:   payload?.skill   ?? '',
          task:    payload?.task    ?? '',
          quality: payload?.quality ?? 'l',
        }),
      })
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
      return await resp.json()
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  // ── OpenClaw Agentic mode (AutoGen AssistantAgent) ─────────────────────
  ipcMain.handle(IPC.OPENCLAW_AGENT, async (_event, payload: {
    task: string; subject: string; context?: string
  }) => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/openclaw/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task:    payload?.task    ?? '',
          subject: payload?.subject ?? '',
          context: payload?.context ?? '',
        }),
      })
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
      return await resp.json()
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  // ── Quiz Generate (Phase 4) ────────────────────────────────────────────
  ipcMain.handle(IPC.QUIZ_GENERATE, async (_event, payload) => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/quiz/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          class_num:     payload?.classNum      ?? 9,
          subject:       payload?.subject       ?? 'Mathematics',
          chapter_index: payload?.chapterIndex  ?? 1,
          topic:         payload?.topic         ?? '',
          num_questions: payload?.numQuestions  ?? 5,
          difficulty:    payload?.difficulty    ?? 'medium',
        }),
      })
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
      return await resp.json()
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  // ── Manim Render (Phase 4, P8-06 fallback) ────────────────────────────
  ipcMain.handle(IPC.MANIM_RENDER, async (_event, payload) => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/manim/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          concept: payload?.concept ?? '',
          subject: payload?.subject ?? 'Mathematics',
          context: payload?.context ?? '',
          quality: payload?.quality ?? 'l',
        }),
      })
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
      const data = await resp.json()
      if (data.ok) return data

      // P8-06: Manim failed → fall back to p5.js via OpenClaw
      console.warn('[IPC] Manim failed, falling back to p5.js:', data.error)
      const p5Resp = await fetch('http://127.0.0.1:7432/openclaw/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action:  'p5',
          concept: payload?.concept ?? '',
          subject: payload?.subject ?? 'Mathematics',
          context: payload?.context ?? '',
        }),
      })
      if (!p5Resp.ok) throw new Error(`p5 fallback HTTP ${p5Resp.status}`)
      const p5Data = await p5Resp.json()
      return { ...p5Data, fallback: 'p5js', original_error: data.error }
    } catch (err) {
      return { ok: false, error: String(err), fallback: 'none' }
    }
  })

  // ── Diagram Generate (Phase 4) ─────────────────────────────────────────
  ipcMain.handle(IPC.DIAGRAM_GEN, async (_event, payload) => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/diagram/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          concept: payload?.concept ?? '',
          subject: payload?.subject ?? 'Science',
          context: payload?.context ?? '',
        }),
      })
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
      return await resp.json()
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  // ── Workspace State (Context Bridge P3-08) ─────────────────────────────
  // Fire-and-forget: renderer sends workspace snapshots to log/analysis
  ipcMain.handle(IPC.WORKSPACE_STATE, (_event, _state) => {
    // Currently logged only. Phase 5 will feed this to mastery tracker.
    return { ok: true }
  })

  // ── Session Save / Resume (Phase 5) ────────────────────────────────────
  ipcMain.handle(IPC.SESSION_SAVE, (_event, payload: {
    studentId: number; subjectId: string; chapterIndex: number;
    lastStepIndex: number; transcript?: unknown[]
  }) => {
    try {
      const { studentId, subjectId, chapterIndex, lastStepIndex, transcript } = payload
      const existing = db.prepare(`
        SELECT id FROM sessions
        WHERE student_id=? AND subject_id=? AND chapter_index=? AND ended_at IS NULL
        ORDER BY started_at DESC LIMIT 1
      `).get(studentId, subjectId, chapterIndex) as { id: number } | undefined

      if (existing) {
        db.prepare(`
          UPDATE sessions SET last_step_index=@step, transcript=@tx WHERE id=@id
        `).run({ step: lastStepIndex, tx: JSON.stringify(transcript ?? []), id: existing.id })
        return { ok: true, sessionId: existing.id }
      } else {
        const info = db.prepare(`
          INSERT INTO sessions (student_id, subject_id, chapter_index, started_at, last_step_index, transcript)
          VALUES (@studentId, @subjectId, @chapterIndex, datetime('now'), @step, @tx)
        `).run({ studentId, subjectId: subjectId, chapterIndex, step: lastStepIndex, tx: JSON.stringify(transcript ?? []) })
        return { ok: true, sessionId: info.lastInsertRowid }
      }
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  ipcMain.handle(IPC.LESSON_RESUME, (_event, { studentId, subjectId, chapterIndex }: {
    studentId: number; subjectId: string; chapterIndex: number
  }) => {
    try {
      const row = db.prepare(`
        SELECT id, last_step_index, transcript FROM sessions
        WHERE student_id=? AND subject_id=? AND chapter_index=? AND ended_at IS NULL
        ORDER BY started_at DESC LIMIT 1
      `).get(studentId, subjectId, chapterIndex) as { id: number; last_step_index: number; transcript: string } | undefined
      if (!row) return { ok: false, error: 'No active session' }
      return {
        ok: true,
        sessionId: row.id,
        lastStepIndex: row.last_step_index,
        transcript: JSON.parse(row.transcript || '[]'),
      }
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  // ── Session End — close an active session ────────────────────────────────
  ipcMain.handle(IPC.SESSION_END, (_event, payload: {
    studentId: number; subjectId?: string; sessionId?: number
  }) => {
    try {
      const { studentId, subjectId, sessionId } = payload
      if (sessionId) {
        // Close specific session
        db.prepare(`UPDATE sessions SET ended_at = datetime('now') WHERE id = ? AND ended_at IS NULL`).run(sessionId)
      } else if (subjectId) {
        // Close all open sessions for this student+subject
        db.prepare(`UPDATE sessions SET ended_at = datetime('now') WHERE student_id = ? AND subject_id = ? AND ended_at IS NULL`).run(studentId, subjectId)
      } else {
        // Close ALL open sessions for this student
        db.prepare(`UPDATE sessions SET ended_at = datetime('now') WHERE student_id = ? AND ended_at IS NULL`).run(studentId)
      }
      return { ok: true }
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  // ── Quiz Answer — save + update mastery (Phase 5) ──────────────────────
  ipcMain.handle(IPC.QUIZ_ANSWER, (_event, payload: {
    sessionId: number; studentId: number; question: string;
    studentAnswer: string; correctAnswer: string; isCorrect: boolean;
    difficulty: number; timeTakenMs?: number;
    subjectId?: string; chapterIndex?: number
  }) => {
    try {
      const { sessionId, studentId, question, studentAnswer, correctAnswer, isCorrect, difficulty, timeTakenMs } = payload
      db.prepare(`
        INSERT INTO quiz_attempts
          (session_id, student_id, question, student_answer, correct_answer, is_correct, difficulty, time_taken_ms, attempted_at)
        VALUES (@sessionId, @studentId, @question, @studentAnswer, @correctAnswer, @isCorrect, @difficulty, @timeTakenMs, datetime('now'))
      `).run({ sessionId, studentId, question, studentAnswer, correctAnswer, isCorrect: isCorrect ? 1 : 0, difficulty, timeTakenMs: timeTakenMs ?? null })

      // BKT mastery update — read current score, apply updateMastery(), write back
      const cp = db.prepare(`
        SELECT mastery_score FROM chapter_progress
        WHERE student_id=? AND subject_id=? AND chapter_index=?
      `).get(studentId, payload.subjectId ?? 'unknown', payload.chapterIndex ?? 0) as { mastery_score: number } | undefined
      const currentMastery = cp?.mastery_score ?? 0.1
      const newMastery = updateMastery(currentMastery, isCorrect)
      db.prepare(`
        INSERT INTO chapter_progress (student_id, subject_id, chapter_index, mastery_score, last_studied_at)
        VALUES (@sid, @subj, @ch, @m, datetime('now'))
        ON CONFLICT(student_id, subject_id, chapter_index)
        DO UPDATE SET mastery_score=@m, last_studied_at=excluded.last_studied_at
      `).run({ sid: studentId, subj: payload.subjectId ?? 'unknown', ch: payload.chapterIndex ?? 0, m: newMastery })

      return { ok: true }
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  // ── Progress Get (Phase 5) ──────────────────────────────────────────────
  ipcMain.handle(IPC.PROGRESS_GET, (_event, { studentId, subjectId }: {
    studentId: number; subjectId: string
  }) => {
    try {
      const rows = db.prepare(`
        SELECT chapter_index, mastery_score, last_studied_at
        FROM chapter_progress WHERE student_id=? AND subject_id=?
        ORDER BY chapter_index
      `).all(studentId, subjectId) as { chapter_index: number; mastery_score: number; last_studied_at: string }[]
      return { ok: true, progress: rows }
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  // ── Free Explore (Phase 5) ──────────────────────────────────────────────
  ipcMain.handle(IPC.EXPLORE_ASK, async (_event, payload) => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/explore/ask', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query:     payload?.query     ?? '',
          class_num: payload?.classNum  ?? 9,
          subject:   payload?.subject   ?? '',
          top_k:     payload?.topK      ?? 5,
        }),
      })
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
      return await resp.json()
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  // ── Revision Generate (Phase 5) ────────────────────────────────────────
  ipcMain.handle(IPC.REVISION_GEN, async (_event, payload) => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/revision/generate', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          class_num:     payload?.classNum      ?? 9,
          subject:       payload?.subject       ?? 'Mathematics',
          chapter_index: payload?.chapterIndex  ?? 1,
          topic:         payload?.topic         ?? '',
        }),
      })
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
      return await resp.json()
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  // ── Past Year Questions Search (P7-08) ─────────────────────────────────
  ipcMain.handle(IPC.PYQ_SEARCH, async (_event, payload) => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/pyq/search', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          class_num:  payload?.classNum  ?? 10,
          subject:    payload?.subject   ?? 'Mathematics',
          query:      payload?.query     ?? '',
          year_from:  payload?.yearFrom  ?? 2015,
          year_to:    payload?.yearTo    ?? 2024,
          top_k:      payload?.topK      ?? 5,
        }),
      })
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
      return await resp.json()
    } catch (err) {
      return { ok: false, error: String(err), results: [] }
    }
  })

  // ── Past Year Questions Add (P7-08, admin) ─────────────────────────────
  ipcMain.handle(IPC.PYQ_ADD, async (_event, payload) => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/pyq/add', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          class_num:     payload?.classNum      ?? 10,
          subject:       payload?.subject       ?? 'Mathematics',
          year:          payload?.year          ?? 2024,
          question:      payload?.question      ?? '',
          answer_key:    payload?.answerKey     ?? '',
          marks:         payload?.marks         ?? 1,
          question_type: payload?.questionType  ?? 'MCQ',
        }),
      })
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
      return await resp.json()
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  // ── Servam status check ────────────────────────────────────────────
  ipcMain.handle(IPC.SERVAM_STATUS, async () => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/llm/servam-status', { signal: AbortSignal.timeout(5000) })
      if (!resp.ok) return { available: false }
      return await resp.json()
    } catch {
      return { available: false }
    }
  })

  // ── NCERT Exercise Solver (Socratic) ──────────────────────────────────────
  ipcMain.handle(IPC.EXERCISE_SOLVE, async (_event, payload) => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/exercise/solve', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({
          question:       payload?.question       ?? '',
          subject:        payload?.subject        ?? 'Mathematics',
          class_num:      payload?.classNum       ?? 9,
          hint_level:     payload?.hintLevel      ?? 0,
          student_answer: payload?.studentAnswer  ?? '',
          history:        payload?.history        ?? [],
          chapter_index:  payload?.chapterIndex   ?? 1,
          language:       payload?.language       ?? 'en',
          professor_name: payload?.professorName  ?? 'Vex',
        }),
        signal: AbortSignal.timeout(60_000),
      })
      if (!resp.ok) return { ok: false, error: `HTTP ${resp.status}` }
      return await resp.json()
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  // ── PDF Reader ────────────────────────────────────────────────────────────────
  ipcMain.handle(IPC.PDF_LOAD, async (_event, payload) => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/pdf/load', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({
          source:  payload?.source  ?? '',
          subject: payload?.subject ?? 'General',
        }),
        signal: AbortSignal.timeout(60_000),
      })
      if (!resp.ok) return { ok: false, error: `HTTP ${resp.status}` }
      return await resp.json()
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  ipcMain.handle(IPC.PDF_EXPLAIN, async (_event, payload) => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/pdf/explain', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({
          topic_title:    payload?.topicTitle    ?? '',
          topic_content:  payload?.topicContent  ?? '',
          subject:        payload?.subject        ?? 'General',
          language:       payload?.language       ?? 'en',
          professor_name: payload?.professorName ?? 'Vex',
        }),
        signal: AbortSignal.timeout(90_000),
      })
      if (!resp.ok) return { ok: false, error: `HTTP ${resp.status}` }
      return await resp.json()
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  // ── AI Chat — context-aware conversational AI ────────────────────────────
  ipcMain.handle(IPC.AI_CHAT, async (_event, payload) => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/ai/chat', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({
          message:        payload?.message        ?? '',
          context:        payload?.context         ?? {},
          history:        payload?.history         ?? [],
          professor_name: payload?.professorName  ?? 'Vex',
          student_name:   payload?.studentName    ?? 'Student',
          class_num:      payload?.classNum       ?? 9,
          language:       payload?.language        ?? 'en',
        }),
        signal: AbortSignal.timeout(60_000),
      })
      if (!resp.ok) return { ok: false, error: `HTTP ${resp.status}` }
      return await resp.json()
    } catch (err) {
      return { ok: false, error: String(err), reply: "I'm having trouble connecting. Let me try again in a moment! 📚" }
    }
  })

  // ── AI Greet — dynamic AI-generated greeting ──────────────────────────────
  ipcMain.handle(IPC.AI_GREET, async (_event, payload) => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/ai/greet', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({
          student_name:   payload?.studentName    ?? 'Student',
          professor_name: payload?.professorName  ?? 'Vex',
          class_num:      payload?.classNum       ?? 9,
          subjects:       payload?.subjects        ?? [],
          language:       payload?.language        ?? 'en',
          time_of_day:    payload?.timeOfDay       ?? 'morning',
          returning_user: payload?.returningUser  ?? false,
        }),
        signal: AbortSignal.timeout(30_000),
      })
      if (!resp.ok) return { ok: false, error: `HTTP ${resp.status}` }
      return await resp.json()
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  // ── Remediation — adaptive re-teaching on consecutive wrong answers ────
  ipcMain.handle(IPC.REMEDIATE, async (_event, payload) => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/remediate', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({
          question:         payload?.question         ?? '',
          student_answer:   payload?.studentAnswer    ?? '',
          correct_answer:   payload?.correctAnswer    ?? '',
          explanation:      payload?.explanation       ?? '',
          subject:          payload?.subject           ?? '',
          class_num:        payload?.classNum          ?? 9,
          chapter_index:    payload?.chapterIndex      ?? 1,
          consecutive_wrong: payload?.consecutiveWrong ?? 1,
          topic_context:    payload?.topicContext       ?? '',
        }),
        signal: AbortSignal.timeout(60_000),
      })
      if (!resp.ok) return { ok: false, error: `HTTP ${resp.status}` }
      return await resp.json()
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  // ── Usage Tracking — daily API usage, context budget, chapter count ─────
  ipcMain.handle(IPC.USAGE_SUMMARY, async () => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/usage/summary', { signal: AbortSignal.timeout(5000) })
      if (!resp.ok) return { error: `HTTP ${resp.status}` }
      return await resp.json()
    } catch (err) {
      return { error: String(err) }
    }
  })

  ipcMain.handle(IPC.USAGE_CONTEXT, async () => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/usage/context', { signal: AbortSignal.timeout(5000) })
      if (!resp.ok) return { ok: false, error: `HTTP ${resp.status}` }
      return await resp.json()
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  ipcMain.handle(IPC.USAGE_TRACK_CH, async (_event, payload) => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/usage/track-chapter', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({
          class_num:     payload?.classNum      ?? 9,
          subject:       payload?.subject       ?? '',
          chapter_index: payload?.chapterIndex  ?? 0,
        }),
      })
      if (!resp.ok) return { ok: false, error: `HTTP ${resp.status}` }
      return await resp.json()
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  ipcMain.handle(IPC.LLM_MODELS, async () => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/llm/models', { signal: AbortSignal.timeout(5000) })
      if (!resp.ok) return { error: `HTTP ${resp.status}` }
      return await resp.json()
    } catch (err) {
      return { error: String(err) }
    }
  })

  // ── Data Management (cache, progress export/reset) ────────────────────────

  ipcMain.handle('data:status', async () => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/data/status', { signal: AbortSignal.timeout(5000) })
      if (!resp.ok) return { ok: false, error: `HTTP ${resp.status}` }
      return await resp.json()
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  ipcMain.handle('data:clear-cache', async () => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/data/clear-cache', {
        method: 'POST', signal: AbortSignal.timeout(10000),
      })
      if (!resp.ok) return { ok: false, error: `HTTP ${resp.status}` }
      return await resp.json()
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  ipcMain.handle('data:export-progress', async () => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/data/export-progress', { signal: AbortSignal.timeout(10000) })
      if (!resp.ok) return { ok: false, error: `HTTP ${resp.status}` }
      return await resp.json()
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  ipcMain.handle('data:reset-progress', async (_event, payload: { confirm: string }) => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/data/reset-progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10000),
      })
      if (!resp.ok) return { ok: false, error: `HTTP ${resp.status}` }
      return await resp.json()
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  // ── Lesson Preview (instant textbook content, no LLM) ─────────────────────

  ipcMain.handle('lesson:preview', async (_event, payload: {
    classNum: number; subject: string; chapterIndex: number; chapterTitle?: string
  }) => {
    try {
      const resp = await fetch('http://127.0.0.1:7432/lesson/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          class_num: payload.classNum,
          subject: payload.subject,
          chapter_index: payload.chapterIndex,
          chapter_title: payload.chapterTitle || '',
        }),
        signal: AbortSignal.timeout(5000),
      })
      if (!resp.ok) return { ok: false, error: `HTTP ${resp.status}` }
      return await resp.json()
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  // ── TTS Stop (interrupt speech) ─────────────────────────────────────────

  ipcMain.handle('tts:stop', () => {
    // TTS is handled client-side (Web Speech API or Kokoro audio playback)
    // This channel exists for completeness; actual stop is in renderer
    return { ok: true }
  })
}
