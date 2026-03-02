/**
 * useKeyboardShortcuts.ts — P8-16
 * Global keyboard shortcuts for the lesson view.
 *
 * Shortcuts:
 *   Space          — pause lesson / open doubt panel
 *   ArrowRight     — next step
 *   ArrowLeft      — previous step (if at index > 0)
 *   r / R          — repeat current step (TTS replay)
 *   Escape         — close any open panel / cancel doubt
 *
 * Only fires when no text input is focused.
 */
import { useEffect } from 'react'

type Handler = () => void

interface ShortcutOptions {
  onPause?:    Handler
  onNext?:     Handler
  onPrev?:     Handler
  onRepeat?:   Handler
  onEscape?:   Handler
  /** When true, shortcuts are disabled (e.g. lesson frozen or not active) */
  disabled?:   boolean
}

function isTyping(): boolean {
  const el = document.activeElement
  if (!el) return false
  const tag = el.tagName.toLowerCase()
  return tag === 'input' || tag === 'textarea' || (el as HTMLElement).isContentEditable
}

export function useKeyboardShortcuts({
  onPause,
  onNext,
  onPrev,
  onRepeat,
  onEscape,
  disabled = false,
}: ShortcutOptions) {
  useEffect(() => {
    if (disabled) return

    const handler = (e: KeyboardEvent) => {
      if (isTyping()) return

      switch (e.key) {
        case ' ':
          e.preventDefault()
          onPause?.()
          break
        case 'ArrowRight':
          e.preventDefault()
          onNext?.()
          break
        case 'ArrowLeft':
          e.preventDefault()
          onPrev?.()
          break
        case 'r':
        case 'R':
          e.preventDefault()
          onRepeat?.()
          break
        case 'Escape':
          e.preventDefault()
          onEscape?.()
          break
      }
    }

    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [disabled, onPause, onNext, onPrev, onRepeat, onEscape])
}
