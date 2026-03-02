import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type Theme = 'dark' | 'light'
export type TtsEngine = 'webspeech' | 'kokoro'
export type TtsVoice = 'af_heart' | 'af_bella' | 'af_sarah' | 'am_adam' | 'am_michael'

interface SettingsState {
  theme:         Theme
  ttsEnabled:    boolean
  ttsEngine:     TtsEngine
  ttsVoice:      TtsVoice
  ttsSpeed:      number
  ttsVolume:     number
  autoAdvance:   boolean   // auto-advance lesson steps after audio ends
  stepDelay:     number    // ms to wait before auto-advance
  showSubtitles: boolean
  language:      'en' | 'hi' | 'ta' | 'te' | 'kn' | 'mr' | 'bn' | 'or'
  soundEnabled:  boolean   // P8-13 UI sound effects

  set:       (patch: Partial<SettingsState>) => void
  setTheme:  (theme: Theme) => void            // P8-14 convenience
  toggleTts: () => void
  reset:     () => void
}

const defaults: Omit<SettingsState, 'set' | 'reset' | 'toggleTts' | 'setTheme'> = {
  theme:         'dark',
  ttsEnabled:    true,
  ttsEngine:     'webspeech',
  ttsVoice:      'af_heart',
  ttsSpeed:      1.0,
  ttsVolume:     1.0,
  autoAdvance:   false,
  stepDelay:     1500,
  showSubtitles: true,
  language:      'en',
  soundEnabled:  true,
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      ...defaults,
      set:       (patch) => set((s) => ({ ...s, ...patch })),
      setTheme:  (theme) => set((s) => ({ ...s, theme })),
      toggleTts: () => set((s) => ({ ...s, ttsEnabled: !s.ttsEnabled })),
      reset:     () => set(defaults),
    }),
    {
      name:        'eduvex-settings',
      // Only persist the user-configurable fields, not functions
      partialize:  (state) => ({
        theme:         state.theme,
        ttsEnabled:    state.ttsEnabled,
        ttsEngine:     state.ttsEngine,
        ttsVoice:      state.ttsVoice,
        ttsSpeed:      state.ttsSpeed,
        ttsVolume:     state.ttsVolume,
        autoAdvance:   state.autoAdvance,
        stepDelay:     state.stepDelay,
        showSubtitles: state.showSubtitles,
        language:      state.language,
        soundEnabled:  state.soundEnabled,
      }),
    }
  )
)
