/**
 * useSoundEffects — P8-13
 * Lightweight Web Audio API sounds for UI events.
 * No external assets required — all tones are synthesised at runtime.
 *
 * Sounds:
 *   click     — short 40 ms tick (button press)
 *   success   — ascending two-tone chime (correct answer / lesson complete)
 *   wrong     — low flat buzz (wrong answer)
 *   levelUp   — triumphant arpeggio (mastery milestone)
 *   notify    — gentle ping (new step ready)
 *
 * Usage:
 *   const { play } = useSoundEffects()
 *   <button onClick={() => play('click')}>Next</button>
 */
import { useCallback, useRef } from 'react'
import { useSettingsStore } from '../store/settingsStore'

export type SoundName = 'click' | 'success' | 'wrong' | 'levelUp' | 'notify'

interface SoundEffects {
  play: (name: SoundName) => void
}

type NoteSpec = { freq: number; start: number; duration: number; type: OscillatorType; gain?: number }

const SOUNDS: Record<SoundName, NoteSpec[]> = {
  click: [
    { freq: 880,  start: 0.00, duration: 0.04, type: 'square', gain: 0.12 },
  ],
  success: [
    { freq: 523,  start: 0.00, duration: 0.12, type: 'triangle', gain: 0.3 },
    { freq: 659,  start: 0.10, duration: 0.12, type: 'triangle', gain: 0.3 },
    { freq: 784,  start: 0.20, duration: 0.20, type: 'triangle', gain: 0.3 },
  ],
  wrong: [
    { freq: 220,  start: 0.00, duration: 0.18, type: 'sawtooth', gain: 0.2 },
    { freq: 196,  start: 0.10, duration: 0.18, type: 'sawtooth', gain: 0.2 },
  ],
  levelUp: [
    { freq: 392,  start: 0.00, duration: 0.10, type: 'triangle', gain: 0.35 },
    { freq: 523,  start: 0.08, duration: 0.10, type: 'triangle', gain: 0.35 },
    { freq: 659,  start: 0.16, duration: 0.10, type: 'triangle', gain: 0.35 },
    { freq: 784,  start: 0.24, duration: 0.20, type: 'triangle', gain: 0.35 },
    { freq: 1047, start: 0.36, duration: 0.30, type: 'triangle', gain: 0.35 },
  ],
  notify: [
    { freq: 1046, start: 0.00, duration: 0.10, type: 'sine', gain: 0.2 },
    { freq: 1318, start: 0.12, duration: 0.10, type: 'sine', gain: 0.2 },
  ],
}

export function useSoundEffects(): SoundEffects {
  const soundEnabled = useSettingsStore((s) => s.soundEnabled)
  const ctxRef = useRef<AudioContext | null>(null)

  const play = useCallback(
    (name: SoundName) => {
      if (!soundEnabled) return
      try {
        if (!ctxRef.current) {
          ctxRef.current = new AudioContext()
        }
        const ctx   = ctxRef.current
        const notes = SOUNDS[name]
        const now   = ctx.currentTime

        for (const note of notes) {
          const osc  = ctx.createOscillator()
          const gain = ctx.createGain()
          osc.type      = note.type
          osc.frequency.setValueAtTime(note.freq, now + note.start)
          gain.gain.setValueAtTime(note.gain ?? 0.25, now + note.start)
          gain.gain.exponentialRampToValueAtTime(0.001, now + note.start + note.duration)
          osc.connect(gain)
          gain.connect(ctx.destination)
          osc.start(now + note.start)
          osc.stop(now + note.start + note.duration + 0.02)
        }
      } catch {
        // AudioContext unavailable (e.g. jsdom in tests) — silently skip
      }
    },
    [soundEnabled],
  )

  return { play }
}
