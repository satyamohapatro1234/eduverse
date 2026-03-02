/**
 * useVoiceInterrupt — (Phase 4) Porcupine wake-word hook.
 * Returns a simple muted stub for now.
 */
export function useVoiceInterrupt(_onWakeWord: () => void) {
  // Phase 4: integrate @picovoice/porcupine-node
  // Wake words: "wait", "I don't understand"
  return { listening: false, error: null }
}
