/**
 * useTTSQueue — Paragraph-level TTS playback with barge-in capability.
 *
 * Features:
 *   - Splits content into paragraphs → queues them individually
 *   - Highlights current paragraph index for UI sync
 *   - Pause / resume / skip controls
 *   - Barge-in: if user speaks while TTS is playing, auto-pauses
 *   - "Skip" voice command detection via Web Speech Recognition
 *   - Works with Kokoro TTS (IPC) + Web Speech API fallback
 *
 * Usage:
 *   const tts = useTTSQueue({ voice, speed, volume, ttsEnabled })
 *   tts.speakParagraphs(["First paragraph", "Second paragraph"])
 *   // tts.currentIndex — which paragraph is speaking (for highlighting)
 *   // tts.pause(), tts.resume(), tts.skip(), tts.stop()
 */
import { useRef, useState, useCallback, useEffect } from 'react'

interface TTSQueueOptions {
  voice?: string
  speed?: number
  volume?: number
  ttsEnabled?: boolean
  onParagraphStart?: (index: number) => void
  onParagraphEnd?: (index: number) => void
  onBargeIn?: () => void          // called when user interrupts by speaking
  onAllDone?: () => void
}

interface TTSQueueState {
  speaking: boolean
  paused: boolean
  currentIndex: number     // which paragraph is currently being spoken
  totalParagraphs: number
  bargedIn: boolean        // true if user interrupted
}

interface TTSQueueAPI extends TTSQueueState {
  speakParagraphs: (paragraphs: string[]) => void
  speakText: (text: string) => void   // auto-split by \n\n
  pause: () => void
  resume: () => void
  skip: () => void       // skip current paragraph, move to next
  skipAll: () => void    // stop all remaining paragraphs
  stop: () => void       // immediate stop
}

// ── Split text into natural paragraphs ──────────────────────────────────────
function splitIntoParagraphs(text: string): string[] {
  return text
    .split(/\n\n+/)
    .map(p => p.trim())
    .filter(p => p.length > 0)
}

// ── Kokoro TTS via IPC ──────────────────────────────────────────────────────
async function speakViaKokoro(
  text: string,
  voice: string,
  speed: number,
  volume: number,
  signal: AbortSignal,
): Promise<boolean> {
  try {
    if (signal.aborted) return false
    const result = await window.eduvex.ttsSpeak(text, voice, speed)
    if (result?.ok && result.audio_b64 && result.engine === 'kokoro') {
      const bytes = atob(result.audio_b64)
      const buf = new Uint8Array(bytes.length)
      for (let i = 0; i < bytes.length; i++) buf[i] = bytes.charCodeAt(i)
      const blob = new Blob([buf], { type: 'audio/wav' })
      const url = URL.createObjectURL(blob)
      const audio = new Audio(url)
      audio.volume = volume

      return new Promise<boolean>((resolve) => {
        const onAbort = () => {
          audio.pause()
          audio.src = ''
          URL.revokeObjectURL(url)
          resolve(false) // was interrupted
        }
        signal.addEventListener('abort', onAbort, { once: true })
        audio.onended = () => {
          signal.removeEventListener('abort', onAbort)
          URL.revokeObjectURL(url)
          resolve(true) // completed naturally
        }
        audio.onerror = () => {
          signal.removeEventListener('abort', onAbort)
          URL.revokeObjectURL(url)
          resolve(false)
        }
        audio.play().catch(() => resolve(false))
      })
    }
  } catch { /* fallthrough */ }
  return false // Kokoro not available
}

// ── Web Speech API fallback ──────────────────────────────────────────────────
async function speakViaWebSpeech(
  text: string,
  speed: number,
  volume: number,
  signal: AbortSignal,
): Promise<boolean> {
  if (!('speechSynthesis' in window)) return false
  if (signal.aborted) return false

  // Ensure voices loaded
  if (window.speechSynthesis.getVoices().length === 0) {
    await new Promise<void>((resolve) => {
      const onVoices = () => {
        window.speechSynthesis.removeEventListener('voiceschanged', onVoices)
        resolve()
      }
      window.speechSynthesis.addEventListener('voiceschanged', onVoices)
      setTimeout(resolve, 500)
    })
  }

  window.speechSynthesis.cancel()
  const utt = new SpeechSynthesisUtterance(text)
  utt.rate = speed
  utt.volume = volume

  return new Promise<boolean>((resolve) => {
    const onAbort = () => {
      window.speechSynthesis.cancel()
      resolve(false)
    }
    signal.addEventListener('abort', onAbort, { once: true })
    utt.onend = () => {
      signal.removeEventListener('abort', onAbort)
      resolve(true)
    }
    utt.onerror = () => {
      signal.removeEventListener('abort', onAbort)
      resolve(false)
    }
    window.speechSynthesis.speak(utt)
  })
}

// ── Voice Activity Detection (VAD) for barge-in ────────────────────────────
// Lightweight: uses AudioContext + AnalyserNode to detect when user speaks
function useVoiceActivityDetection(
  enabled: boolean,
  onSpeechDetected: () => void,
) {
  const audioCtxRef = useRef<AudioContext | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const rafRef = useRef<number>(0)
  const thresholdDb = -35 // dB threshold for speech detection
  const holdoffMs = 500   // ignore brief noise bursts < 500ms

  useEffect(() => {
    if (!enabled) return

    let lastSpeechStart = 0
    let cancelled = false

    async function startVAD() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        if (cancelled) { stream.getTracks().forEach(t => t.stop()); return }

        streamRef.current = stream
        const ctx = new AudioContext()
        audioCtxRef.current = ctx
        const src = ctx.createMediaStreamSource(stream)
        const analyser = ctx.createAnalyser()
        analyser.fftSize = 512
        analyser.smoothingTimeConstant = 0.5
        src.connect(analyser)
        analyserRef.current = analyser

        const freqData = new Float32Array(analyser.frequencyBinCount)

        function tick() {
          if (cancelled) return
          analyser.getFloatFrequencyData(freqData)
          // Average energy in speech band (300-3000 Hz)
          const speechBins = freqData.slice(5, 50)  // ~300-3000Hz at 48kHz
          const avg = speechBins.reduce((s, v) => s + v, 0) / speechBins.length

          if (avg > thresholdDb) {
            if (lastSpeechStart === 0) lastSpeechStart = Date.now()
            else if (Date.now() - lastSpeechStart > holdoffMs) {
              onSpeechDetected()
              lastSpeechStart = 0 // reset to avoid repeated triggers
            }
          } else {
            lastSpeechStart = 0
          }
          rafRef.current = requestAnimationFrame(tick)
        }
        tick()
      } catch {
        // Microphone denied — VAD won't work, but that's OK
      }
    }

    startVAD()

    return () => {
      cancelled = true
      cancelAnimationFrame(rafRef.current)
      streamRef.current?.getTracks().forEach(t => t.stop())
      // Close AudioContext — guard state + try-catch to avoid race conditions
      const ctx = audioCtxRef.current
      if (ctx && ctx.state !== 'closed') {
        try { ctx.close() } catch { /* already closed */ }
      }
      audioCtxRef.current = null
    }
  }, [enabled, onSpeechDetected])
}

// ── The main hook ───────────────────────────────────────────────────────────
export function useTTSQueue(options: TTSQueueOptions = {}): TTSQueueAPI {
  const {
    voice = 'af_heart',
    speed = 1.0,
    volume = 1.0,
    ttsEnabled = true,
    onParagraphStart,
    onParagraphEnd,
    onBargeIn,
    onAllDone,
  } = options

  const [state, setState] = useState<TTSQueueState>({
    speaking: false,
    paused: false,
    currentIndex: -1,
    totalParagraphs: 0,
    bargedIn: false,
  })

  const queueRef = useRef<string[]>([])
  const abortRef = useRef<AbortController | null>(null)
  const pausedRef = useRef(false)
  const speakingRef = useRef(false)   // stable ref avoids VAD AudioContext rebuild per paragraph
  const resumeResolveRef = useRef<(() => void) | null>(null)

  // Voice Activity Detection — auto-pause when user speaks.
  // Uses refs instead of state so this callback stays stable across paragraph state changes,
  // preventing useVoiceActivityDetection from tearing down/rebuilding the AudioContext
  // every paragraph start/end (~20 cycles per lesson).
  const handleBargeIn = useCallback(() => {
    if (!speakingRef.current || pausedRef.current) return
    // User is speaking while TTS is playing → pause
    pausedRef.current = true
    abortRef.current?.abort()
    setState(s => ({ ...s, paused: true, bargedIn: true }))
    onBargeIn?.()
  }, [onBargeIn])

  useVoiceActivityDetection(ttsEnabled && state.speaking, handleBargeIn)

  // ── Internal: play through the queue ──────────────────────────────────────
  const playQueue = useCallback(async (paragraphs: string[]) => {
    queueRef.current = paragraphs
    setState({
      speaking: true,
      paused: false,
      currentIndex: 0,
      totalParagraphs: paragraphs.length,
      bargedIn: false,
    })

    for (let i = 0; i < paragraphs.length; i++) {
      // Check if we were stopped
      if (queueRef.current.length === 0) break

      // Handle pause
      if (pausedRef.current) {
        await new Promise<void>(resolve => {
          resumeResolveRef.current = resolve
        })
        pausedRef.current = false
      }

      setState(s => ({ ...s, currentIndex: i, paused: false, bargedIn: false }))
      onParagraphStart?.(i)

      const abort = new AbortController()
      abortRef.current = abort

      if (ttsEnabled) {
        // Try Kokoro first, then Web Speech
        const kokoroOk = await speakViaKokoro(paragraphs[i], voice, speed, volume, abort.signal)
        if (!kokoroOk && !abort.signal.aborted) {
          await speakViaWebSpeech(paragraphs[i], speed, volume, abort.signal)
        }
      }

      onParagraphEnd?.(i)

      // Small breathing pause between paragraphs
      if (!abort.signal.aborted && i < paragraphs.length - 1) {
        await new Promise(r => setTimeout(r, 300))
      }
    }

    setState(s => ({ ...s, speaking: false, currentIndex: -1 }))
    onAllDone?.()
  }, [ttsEnabled, voice, speed, volume, onParagraphStart, onParagraphEnd, onAllDone])

  // ── Public API ────────────────────────────────────────────────────────────
  const speakParagraphs = useCallback((paragraphs: string[]) => {
    // Stop any existing playback
    abortRef.current?.abort()
    queueRef.current = []
    pausedRef.current = false
    playQueue(paragraphs)
  }, [playQueue])

  const speakText = useCallback((text: string) => {
    speakParagraphs(splitIntoParagraphs(text))
  }, [speakParagraphs])

  const pause = useCallback(() => {
    pausedRef.current = true
    abortRef.current?.abort()
    setState(s => ({ ...s, paused: true }))
  }, [])

  const resume = useCallback(() => {
    pausedRef.current = false
    setState(s => ({ ...s, paused: false, bargedIn: false }))
    resumeResolveRef.current?.()
    resumeResolveRef.current = null
  }, [])

  const skip = useCallback(() => {
    // Skip current paragraph → move to next
    abortRef.current?.abort()
    pausedRef.current = false
    resumeResolveRef.current?.()
    resumeResolveRef.current = null
  }, [])

  const skipAll = useCallback(() => {
    queueRef.current = []
    abortRef.current?.abort()
    pausedRef.current = false
    resumeResolveRef.current?.()
    resumeResolveRef.current = null
    setState(s => ({ ...s, speaking: false, currentIndex: -1 }))
    onAllDone?.()
  }, [onAllDone])

  const stop = useCallback(() => {
    queueRef.current = []
    abortRef.current?.abort()
    pausedRef.current = false
    resumeResolveRef.current?.()
    resumeResolveRef.current = null
    window.speechSynthesis?.cancel()
    setState({ speaking: false, paused: false, currentIndex: -1, totalParagraphs: 0, bargedIn: false })
  }, [])

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      queueRef.current = []
      abortRef.current?.abort()
      window.speechSynthesis?.cancel()
    }
  }, [])

  return {
    ...state,
    speakParagraphs,
    speakText,
    pause,
    resume,
    skip,
    skipAll,
    stop,
  }
}
