/**
 * useLesson — IPC bindings + lesson state machine.
 * Wraps the lessonStore and window.eduvex calls in one reusable hook.
 *
 * Progress: streams real SSE events from /lesson/generate-stream (Python director)
 * instead of using setInterval fake progress. Falls back to window.eduvex.startLesson
 * IPC if SSE fails.
 */
import { useCallback, useRef } from 'react'
import { PYTHON_BASE } from '../../../shared/constants'
import { useLessonStore } from '../store/lessonStore'
import { useStudentStore } from '../store/studentStore'

/** Parse SSE data lines from a ReadableStream text chunk */
function parseSSEChunk(chunk: string): Array<Record<string, unknown>> {
  const events: Array<Record<string, unknown>> = []
  for (const line of chunk.split('\n')) {
    const trimmed = line.trim()
    if (trimmed.startsWith('data:')) {
      try {
        events.push(JSON.parse(trimmed.slice(5).trim()))
      } catch {
        // malformed JSON — skip silently
      }
    }
  }
  return events
}

export function useLesson() {
  const store        = useLessonStore()
  const studentId    = useStudentStore((s) => s.id) ?? 1   // fallback to 1 for fresh installs
  const setLastLesson = useStudentStore((s) => s.setLastLesson)
  const sessionIdRef = useRef<number | null>(null)
  const abortRef     = useRef<AbortController | null>(null)
  // keep lesson meta for lastLesson updates in nextStep
  const lessonMetaRef = useRef<{ classNum: number; subject: string; chapterIndex: number; chapterTitle: string }>({
    classNum: 9, subject: '', chapterIndex: 0, chapterTitle: '',
  })
  // Track latest steps for silent upgrades (teacher rewrite / skill enrichment)
  const latestStepsRef = useRef<Parameters<typeof store.startLesson>[2] | null>(null)

  const startLesson = useCallback(async (
    classNum:     number,
    subject:      string,
    chapterIndex: number,
    chapterTitle: string,
  ) => {
    store.setStatus('loading')
    store.setLoadingProgress(5, 'Starting Vex…')

    // Save lesson meta for lastLesson tracking
    lessonMetaRef.current = { classNum, subject, chapterIndex, chapterTitle }

    // Cancel any previous pending request
    abortRef.current?.abort()
    abortRef.current = new AbortController()
    const signal = abortRef.current.signal

    try {
      // ── Close any previous open session before starting a new one ──────
      store.setLoadingProgress(6, 'Saving previous session…')
      if (sessionIdRef.current) {
        try {
          await window.eduvex.sessionEnd({ studentId, sessionId: sessionIdRef.current })
        } catch { /* best effort */ }
        sessionIdRef.current = null
      }
      // Also close any orphaned open sessions for this student
      try {
        await window.eduvex.sessionEnd({ studentId })
      } catch { /* best effort */ }

      // ── Session resume check ───────────────────────────────────────────────
      store.setLoadingProgress(8, 'Checking previous sessions…')

      // Wrap lessonResume in a 10-second timeout to prevent hanging on locked SQLite
      let resumeResult: { ok: boolean; sessionId?: number; lastStepIndex?: number } | null = null
      try {
        resumeResult = await Promise.race([
          window.eduvex.lessonResume(studentId, subject.toLowerCase(), chapterIndex),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 10_000)),
        ])
      } catch {
        // Resume check failed — continue without it
        resumeResult = null
      }

      if (resumeResult?.ok && resumeResult.sessionId) {
        sessionIdRef.current = resumeResult.sessionId
      }

      // Intermediate progress update so user doesn't see "8%" for too long
      store.setLoadingProgress(10, 'Connecting to AI backend…')

      // ── Stream progressive events from Orchestrator via SSE ───────────────
      type LessonData = { chapter: string; subject: string; steps: Parameters<typeof store.startLesson>[2] }
      let lesson: LessonData | null = null
      let sseError = false

      // Tick progress slowly while waiting for SSE connection (so UI doesn't look frozen)
      let tickPct = 10
      const progressTicker = setInterval(() => {
        if (tickPct < 28) {
          tickPct += 1
          store.setLoadingProgress(tickPct, tickPct < 15 ? 'Connecting to AI backend\u2026' : 'Waiting for AI model\u2026')
        }
      }, 2000)

      try {
        // 30-second timeout for the initial connection (response headers)
        // Use a secondary AbortController so we can clear the timer after connection
        const connectAC = new AbortController()
        const connectTimer = setTimeout(() => connectAC.abort('Connection timeout'), 30_000)
        // Also abort if user cancels
        signal.addEventListener('abort', () => connectAC.abort('User cancelled'), { once: true })

        const resp = await fetch(`${PYTHON_BASE}/lesson/generate-stream`, {
          method:  'POST',
          headers: { 'Content-Type': 'application/json' },
          body:    JSON.stringify({
            class_num:     classNum,
            subject,
            chapter_index: chapterIndex,
            chapter_title: chapterTitle,
          }),
          signal: connectAC.signal,
        })
        clearTimeout(connectTimer)
        clearInterval(progressTicker)

        if (resp.ok && resp.body) {
          const reader  = resp.body.getReader()
          const decoder = new TextDecoder()
          let buffer    = ''

          // 180-second wall-clock cut-off (progressive pipeline is longer)
          const deadline = Date.now() + 180_000
          while (Date.now() < deadline) {
            const { done, value } = await reader.read()
            if (done) break
            buffer += decoder.decode(value, { stream: true })
            // Flush complete SSE messages (double-newline terminated)
            const parts = buffer.split('\n\n')
            buffer = parts.pop() ?? ''
            for (const part of parts) {
              const events = parseSSEChunk(part)
              for (const ev of events) {
                const pct   = typeof ev.progress === 'number' ? ev.progress : 0
                const stage = typeof ev.stage    === 'string' ? ev.stage    : ''
                const evType = typeof ev.type === 'string' ? ev.type : 'progress'

                // ── Handle progressive event types ────────────────────────
                if (evType === 'preview' && ev.preview_text) {
                  // Show textbook preview immediately — student reads while AI generates
                  store.setTextbookPreview(ev.preview_text as string)
                  store.setLoadingProgress(pct, stage)
                }
                else if (evType === 'steps_raw' && ev.steps) {
                  // Base steps ready — can start lesson with raw content
                  latestStepsRef.current = ev.steps as LessonData['steps']
                  store.setLoadingProgress(pct, stage)
                }
                else if (evType === 'steps_enhanced' && ev.steps) {
                  // Teacher rewrite done — silently upgrade steps
                  latestStepsRef.current = ev.steps as LessonData['steps']
                  store.updateSteps(ev.steps as LessonData['steps'])
                  store.setLoadingProgress(pct, stage)
                }
                else if (evType === 'steps_final' && ev.steps) {
                  // Skill enrichment done — final upgrade
                  latestStepsRef.current = ev.steps as LessonData['steps']
                  store.updateSteps(ev.steps as LessonData['steps'])
                  store.setLoadingProgress(pct, stage)
                }
                else if (evType === 'done' && ev.ok && ev.lesson) {
                  // Full lesson ready
                  lesson = ev.lesson as LessonData
                  store.setLoadingProgress(100, 'Ready!')
                }
                else if (!ev.ok && ev.error) {
                  sseError = true
                  console.error('[useLesson] SSE error:', ev.error)
                }
                else if (stage && pct < 100) {
                  // Regular progress update
                  store.setLoadingProgress(pct, stage)
                }
              }
            }
            if (lesson || sseError) break
          }
          reader.cancel()
        } else {
          sseError = true
        }
      } catch (fetchErr) {
        clearInterval(progressTicker)
        if ((fetchErr as Error)?.name === 'AbortError') {
          // User cancelled
          store.reset()
          return
        }
        if ((fetchErr as Error)?.name === 'TimeoutError') {
          console.warn('[useLesson] SSE connection timed out after 30s, falling back to IPC')
          store.setLoadingProgress(12, 'AI backend slow \u2014 trying alternative\u2026')
        } else {
          console.warn('[useLesson] SSE fetch failed, falling back to IPC:', fetchErr)
        }
        sseError = true
      }

      // ── Fallback: IPC startLesson if SSE failed or returned no lesson ──────
      if (!lesson && !sseError) {
        store.setLoadingProgress(60, 'Generating lesson…')
      }
      if (!lesson) {
        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('timeout')), 90_000)
        )
        const result = await Promise.race([
          window.eduvex.startLesson({ classNum, subject, chapterIndex, chapterTitle }),
          timeoutPromise,
        ])
        if (result?.ok && result.lesson) {
          lesson = result.lesson as LessonData
        }
      }

      store.setLoadingProgress(95, 'Loading lesson…')

      if (lesson) {
        // If student was reading the textbook preview, give a brief transition delay
        const wasInPreview = store.previewReady
        if (wasInPreview) {
          store.setLoadingProgress(98, 'Your lesson is ready! Transitioning…')
          await new Promise(resolve => setTimeout(resolve, 1500))  // smooth transition feel
        }

        const safeSteps = lesson.steps ?? []
        store.startLesson(lesson.subject, lesson.chapter, safeSteps)

        // ── Persist last lesson for Dashboard continue card ────────────────
        setLastLesson({ classNum, subject, chapterIndex, chapterTitle, stepIndex: 0 })

        // ── Save session ────────────────────────────────────────────────────
        const saveResult = await window.eduvex.sessionSave({
          studentId,
          subjectId: subject.toLowerCase(),
          chapterIndex,
          lastStepIndex: resumeResult?.lastStepIndex ?? 0,
        })
        if (saveResult?.ok && saveResult.sessionId) {
          sessionIdRef.current = saveResult.sessionId
        }

        const startStep = resumeResult?.lastStepIndex ?? 0
        if (safeSteps.length > 0) {
          for (let i = 0; i < startStep && i < safeSteps.length - 1; i++) {
            store.nextStep()
          }
          store.addMessage('vex', safeSteps[Math.min(startStep, safeSteps.length - 1)].content)
        }
      } else {
        // No lesson from SSE or IPC — reset fully so user can try again
        store.reset()
      }
    } catch (err) {
      console.error('[useLesson] startLesson failed:', err)
      store.reset()
    }
  }, [store])

  const nextStep = useCallback(async () => {
    const { currentStepIndex, steps } = store
    if (currentStepIndex < steps.length - 1) {
      store.nextStep()
      const newStepIdx = currentStepIndex + 1
      store.addMessage('vex', steps[newStepIdx].content)

      // Update lastLesson step tracker
      const m = lessonMetaRef.current
      setLastLesson({ ...m, stepIndex: newStepIdx })

      // Persist progress
      if (sessionIdRef.current) {
        try {
          await window.eduvex.sessionSave({
            studentId,
            subjectId: lessonMetaRef.current.subject.toLowerCase() || 'unknown',
            chapterIndex: lessonMetaRef.current.chapterIndex || 0,
            lastStepIndex: newStepIdx,
          })
        } catch { /* best effort — session save is non-critical */ }
      }
    } else {
      store.setStatus('done')
    }
  }, [store, setLastLesson])

  const submitQuizAnswer = useCallback(async (
    question: string,
    studentAnswer: string,
    correctAnswer: string,
    isCorrect: boolean,
    difficulty = 2,
    timeTakenMs?: number,
  ) => {
    if (!sessionIdRef.current) return
    try {
      await window.eduvex.quizAnswer({
        sessionId: sessionIdRef.current,
        studentId,
        question,
        studentAnswer,
        correctAnswer,
        isCorrect,
        difficulty,
        timeTakenMs,
      })
    } catch { /* best effort — quiz answer save is non-critical */ }
  }, [studentId])

  const cancelLesson = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
    // Close the current session so it doesn't resurrect on resume
    if (sessionIdRef.current) {
      window.eduvex.sessionEnd({ studentId, sessionId: sessionIdRef.current }).catch(() => {})
      sessionIdRef.current = null
    }
    store.reset()
  }, [store, studentId])

  return {
    ...store,
    startLesson,
    nextStep,
    cancelLesson,
    submitQuizAnswer,
    sessionId: sessionIdRef.current,
  }
}


