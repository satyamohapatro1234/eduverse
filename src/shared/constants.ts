/**
 * EduVex shared constants
 * Import this instead of hardcoding strings anywhere in the app.
 */

/** Local FastAPI backend port */
export const PYTHON_PORT = 7432
export const PYTHON_BASE = `http://127.0.0.1:${PYTHON_PORT}`

/** Design tokens as JS constants (mirrors tailwind.config + CSS vars) */
export const COLORS = {
  bg:            '#0A0A0F',
  surface:       '#12121A',
  surfaceElevated:'#1A1A28',
  border:        '#2A2A40',
  primary:       '#6C63FF',
  secondary:     '#00D9FF',
  success:       '#22D3A0',
  warning:       '#FFAA00',
  error:         '#FF4F6A',
  textPrimary:   '#F0F0FF',
  textSecondary: '#8080A8',
  textDisabled:  '#404060',
} as const

/** Mastery thresholds */
export const MASTERY = {
  NOT_STARTED:  0,
  BEGINNER:     0.25,
  DEVELOPING:   0.50,
  PROFICIENT:   0.70,
  MASTERED:     0.90,
} as const

/** Ollama model names */
export const MODELS = {
  DEFAULT:  'granite3.2-vision:2b',  // Lessons, chat, teacher rewrite
  CODE:    'qwen2.5-coder:3b',      // Code generation (OpenClaw)
  MATH:    'llama3.2:3b',           // Math/STEM reasoning
  DIRECTOR: 'granite3.2-vision:2b', // Deprecated alias
  OPENCLAW: 'qwen2.5-coder:3b',    // Deprecated alias
} as const

/** Supported cloud API providers */
export const API_PROVIDERS = ['gemini', 'openai', 'anthropic'] as const
export type ApiProvider = (typeof API_PROVIDERS)[number]

/** Visualization tools */
export const VIZ_TOOLS = ['geogebra', 'desmos', 'phet', 'mafs', 'excalidraw', 'manim', 'p5'] as const
export type VizTool = (typeof VIZ_TOOLS)[number]

/** Supported subject IDs (matches NCERT manifest names) */
export const SUBJECT_EMOJI: Record<string, string> = {
  Mathematics:  '📐',
  Science:      '🔬',
  Physics:      '⚡',
  Chemistry:    '🧪',
  Biology:      '🧬',
  History:      '📜',
  Geography:    '🌍',
  Civics:       '⚖️',
  Economics:    '💹',
  English:      '📖',
  Hindi:        '🔤',
  EVS:          '🌿',
  AccountancyI: '📊',
  AccountancyII:'📊',
  Business:     '💼',
  PolSci:       '🏛️',
}

/** App route paths */
export const ROUTES = {
  WELCOME:   '/',
  PROFILE:   '/onboarding/profile',
  APIKEYS:   '/onboarding/apikeys',
  SUBJECTS:  '/onboarding/subjects',
  SYNC:      '/onboarding/sync',
  DASHBOARD: '/dashboard',
  LEARN:     '/learn',
  PROGRESS:  '/progress',
  EXPLORE:   '/explore',
  SETTINGS:  '/settings',
} as const
