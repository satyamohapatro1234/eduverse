/**
 * useSpeechInput — Web Speech API STT hook
 *
 * Supports:
 *   'en'  → English (en-IN)   — English to English
 *   'hi'  → Hindi  (hi-IN)    — Hindi to Hindi / Hindi to English
 *   'hi'  with hinglish flag  — Hinglish recognised via hi-IN
 *   'ta'  → Tamil  (ta-IN)
 *   'te'  → Telugu (te-IN)
 *
 * The Web Speech API ships with Electron's Chromium — no external dep needed.
 */

import { useState, useRef, useCallback, useEffect } from 'react'

// Map EduVex student language codes → BCP-47 codes accepted by Web Speech API
const LANG_MAP: Record<string, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  ta: 'ta-IN',
  te: 'te-IN',
}

export interface SpeechInputState {
  listening:   boolean
  transcript:  string   // final recognised text
  interim:     string   // still-in-progress partial text
  error:       string | null
  supported:   boolean
}

export interface SpeechInputControls {
  start:   () => void
  stop:    () => void
  reset:   () => void
}

type UseSpeechInputReturn = SpeechInputState & SpeechInputControls

// Extend Window so TypeScript is happy
declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognition
    webkitSpeechRecognition?: new () => SpeechRecognition
  }
  // Web Speech API types (not available in standard TS lib)
  interface SpeechRecognition extends EventTarget {
    lang: string
    continuous: boolean
    interimResults: boolean
    maxAlternatives: number
    start(): void
    stop(): void
    abort(): void
    onresult: ((event: SpeechRecognitionEvent) => void) | null
    onerror: ((event: SpeechRecognitionErrorEvent) => void) | null
    onend: (() => void) | null
    onstart: (() => void) | null
  }
  interface SpeechRecognitionEvent extends Event {
    readonly results: SpeechRecognitionResultList
    readonly resultIndex: number
  }
  interface SpeechRecognitionErrorEvent extends Event {
    readonly error: string
    readonly message: string
  }
}

export function useSpeechInput(
  language: 'en' | 'hi' | 'ta' | 'te' = 'en',
  continuous = false,
): UseSpeechInputReturn {
  const [listening,  setListening]  = useState(false)
  const [transcript, setTranscript] = useState('')
  const [interim,    setInterim]    = useState('')
  const [error,      setError]      = useState<string | null>(null)

  const recognitionRef = useRef<SpeechRecognition | null>(null)
  const finalRef = useRef('')  // accumulates final segments

  // Check support once
  const supported = typeof window !== 'undefined' &&
    !!(window.SpeechRecognition ?? window.webkitSpeechRecognition)

  // Build / rebuild recognition when language changes
  useEffect(() => {
    if (!supported) return

    const SpeechRec = window.SpeechRecognition ?? window.webkitSpeechRecognition!
    const rec = new SpeechRec()
    rec.lang              = LANG_MAP[language] ?? 'en-IN'
    rec.continuous        = continuous
    rec.interimResults    = true
    rec.maxAlternatives   = 1

    rec.onstart = () => {
      setListening(true)
      setError(null)
    }

    rec.onresult = (evt: SpeechRecognitionEvent) => {
      let newFinal = ''
      let newInterim = ''
      for (let i = evt.resultIndex; i < evt.results.length; i++) {
        const result = evt.results[i]
        if (result.isFinal) {
          newFinal += result[0].transcript + ' '
        } else {
          newInterim += result[0].transcript
        }
      }
      if (newFinal) {
        finalRef.current += newFinal
        setTranscript(finalRef.current.trim())
      }
      setInterim(newInterim)
    }

    rec.onerror = (evt: SpeechRecognitionErrorEvent) => {
      // 'no-speech' is common and not a real error
      if (evt.error !== 'no-speech') {
        setError(evt.error)
      }
      setListening(false)
    }

    rec.onend = () => {
      setListening(false)
      setInterim('')
    }

    recognitionRef.current = rec

    return () => {
      try { rec.stop() } catch { /* ignore */ }
    }
  }, [language, continuous, supported])

  const start = useCallback(() => {
    if (!supported || !recognitionRef.current || listening) return
    finalRef.current = ''
    setTranscript('')
    setInterim('')
    setError(null)
    try {
      recognitionRef.current.start()
    } catch (e) {
      setError(String(e))
    }
  }, [supported, listening])

  const stop = useCallback(() => {
    if (!recognitionRef.current) return
    try { recognitionRef.current.stop() } catch { /* ignore */ }
    setListening(false)
  }, [])

  const reset = useCallback(() => {
    stop()
    finalRef.current = ''
    setTranscript('')
    setInterim('')
    setError(null)
  }, [stop])

  return { listening, transcript, interim, error, supported, start, stop, reset }
}
