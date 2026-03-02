/**
 * useDoubt.ts — Phase 6 (P6-07)
 * Full state machine for doubt resolution.
 *
 * States:
 *   IDLE → INTERRUPTED → CLASSIFYING → RESOLVING → CHECKING → RESUMING → IDLE
 *
 * Integrates with useLessonStore (freeze/thaw) and window.eduvex.resolveDoubt.
 */
import { useState, useCallback, useRef } from 'react'
import { useLessonStore } from '../store/lessonStore'

export type DoubtState =
  | 'IDLE'
  | 'INTERRUPTED'
  | 'CLASSIFYING'
  | 'RESOLVING'
  | 'CHECKING'
  | 'RESUMING'

export interface DoubtResult {
  strategy:    string
  label:       string
  response:    string
  resolved:    boolean
  nextAttempt: number
  doubtType:   string
}

interface UseDoubtOptions {
  currentStep?:  Record<string, unknown>
  subject:       string
  classNum:      number
  chapterIndex:  number
  onResolved?:   () => void
}

export function useDoubt({
  currentStep = {},
  subject,
  classNum,
  chapterIndex,
  onResolved,
}: UseDoubtOptions) {
  const [state,   setState]   = useState<DoubtState>('IDLE')
  const [error,   setError]   = useState<string | null>(null)
  const [result,  setResult]  = useState<DoubtResult | null>(null)
  const [attempt, setAttempt] = useState(0)

  const freezeLesson = useLessonStore((s) => s.freezeLesson)
  const thawLesson   = useLessonStore((s) => s.thawLesson)
  const addMessage   = useLessonStore((s) => s.addMessage)

  const attemptRef = useRef(attempt)
  attemptRef.current = attempt

  const _resolveDoubt = useCallback(async (doubtText: string) => {
    setState('CLASSIFYING')
    setError(null)

    try {
      setState('RESOLVING')
      const res = await window.eduvex.resolveDoubt({
        question:     doubtText,
        currentStep:  currentStep,
        subject,
        classNum,
        chapterIndex,
        attempt:      attemptRef.current,
      })

      if (res && !res.error) {
        const r: DoubtResult = {
          strategy:    res.strategy     ?? 'reexplain',
          label:       res.label        ?? 'Re-explanation',
          response:    res.response     ?? '',
          resolved:    res.resolved     ?? false,
          nextAttempt: res.next_attempt ?? attemptRef.current + 1,
          doubtType:   res.doubt_type   ?? 'A',
        }
        setResult(r)
        setAttempt(r.nextAttempt)
        addMessage('vex', r.response)
        setState('CHECKING')
      } else {
        setError(res?.error ?? 'Doubt resolution failed')
        setState('IDLE')
        thawLesson()
      }
    } catch (err) {
      setError(String(err))
      setState('IDLE')
      thawLesson()
    }
  }, [currentStep, subject, classNum, chapterIndex, thawLesson, addMessage])

  /** Interrupt the lesson with a student doubt. */
  const interrupt = useCallback((doubtText: string) => {
    if (!doubtText.trim()) return
    setState('INTERRUPTED')
    freezeLesson()
    addMessage('student', doubtText)
    _resolveDoubt(doubtText)
  }, [freezeLesson, addMessage, _resolveDoubt])

  /** Student is satisfied — resume lesson. */
  const markResolved = useCallback(() => {
    setState('RESUMING')
    setResult(null)
    thawLesson()
    setTimeout(() => {
      setState('IDLE')
      onResolved?.()
    }, 400)
  }, [thawLesson, onResolved])

  /** Student still confused — try next strategy. */
  const tryAgain = useCallback((doubtText: string) => {
    _resolveDoubt(doubtText)
  }, [_resolveDoubt])

  /** Cancel doubt flow, resume lesson. */
  const cancel = useCallback(() => {
    setState('IDLE')
    setResult(null)
    setError(null)
    thawLesson()
  }, [thawLesson])

  /** Reset after chapter change. */
  const resetAttempts = useCallback(() => {
    setAttempt(0)
  }, [])

  // Legacy compatibility (Phase 2 callers)
  const submitDoubt = interrupt
  const resolve     = markResolved

  return {
    doubtState:   state,
    doubtResponse: result?.response ?? null,
    state,
    error,
    result,
    attempt,
    isActive:     state !== 'IDLE',
    isLoading:    state === 'CLASSIFYING' || state === 'RESOLVING',
    interrupt,
    submitDoubt,
    markResolved,
    resolve,
    tryAgain,
    cancel,
    resetAttempts,
  }
}

