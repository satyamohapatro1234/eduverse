import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Card } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { VaultManager } from '../components/vault/VaultManager'
import { useStudentStore } from '../store/studentStore'

const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'ta', label: 'தமிழ்' },
  { code: 'te', label: 'తెలుగు' },
  { code: 'kn', label: 'ಕನ್ನಡ' },
  { code: 'mr', label: 'मराठी' },
  { code: 'bn', label: 'বাংলা' },
  { code: 'or', label: 'ଓଡ଼ିଆ' },
]

const THEMES = ['Dark', 'AMOLED', 'Young Learner'] as const

/** Persist language + theme choice. IPC updates Python backend env. */
function usePersistentSettings() {
  const [language, setLanguage] = useState(() => localStorage.getItem('eduvex_lang') ?? 'en')
  const [theme, setTheme]       = useState<(typeof THEMES)[number]>(
    () => (localStorage.getItem('eduvex_theme') ?? 'Dark') as (typeof THEMES)[number]
  )

  useEffect(() => {
    localStorage.setItem('eduvex_lang', language)
    // Tell backend the student language so prompts switch accordingly
    window.eduvex?.saveKey?.('STUDENT_LANG', language).catch(() => {})
    // Apply Young Learner font scaling
    if (theme === 'Young Learner') {
      document.documentElement.style.setProperty('--base-font', '20px')
      document.documentElement.style.setProperty('--bg-primary', '#0E1B2A')
    } else {
      document.documentElement.style.removeProperty('--base-font')
      document.documentElement.style.removeProperty('--bg-primary')
    }
  }, [language, theme])

  return { language, setLanguage, theme, setTheme }
}

export function Settings() {
  const { language, setLanguage, theme, setTheme } = usePersistentSettings()
  const setProfile      = useStudentStore((s) => s.setProfile)

  // Sync language selection to studentStore so AI/lesson calls pick up the change immediately
  useEffect(() => {
    setProfile({ language: language as 'en' | 'hi' | 'ta' | 'te' })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language])
  const storeClass      = useStudentStore((s) => s.classNum)
  const onboardingDone  = useStudentStore((s) => s.onboardingDone)
  const storeProfName   = useStudentStore((s) => s.professorName)

  const [saved, setSaved]         = useState(false)
  const [classNum, setClassNum]   = useState(() => Number(localStorage.getItem('eduvex_class') ?? storeClass))
  const [profName, setProfName]   = useState(storeProfName || 'Vex')
  const navigate = useNavigate()

  const save = () => {
    localStorage.setItem('eduvex_class', String(classNum))
    // Sync to the global studentStore so Dashboard / QuickRevision / Explore all see the new class immediately
    if (!onboardingDone) setProfile({ classNum })
    setProfile({ professorName: profName.trim() || 'Vex' })
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  return (
    <div style={{ flex: 1, padding: 28, overflowY: 'auto', maxWidth: 680 }}>
      <h2 style={{ fontSize: 20, fontWeight: 700, color: '#F0F0FF', marginBottom: 6 }}>Settings</h2>
      <p style={{ fontSize: 13, color: '#8080A8', marginBottom: 28 }}>Customise your EduVex experience</p>

      {/* Language (P7-05) */}
      <Card padding={20} style={{ marginBottom: 16 }}>
        <h3 style={{ fontSize: 14, fontWeight: 600, color: '#A0A0C0', marginBottom: 6 }}>Language</h3>
        <p style={{ fontSize: 12, color: '#606080', marginBottom: 12 }}>
          Selects the language Vex speaks and the NCERT textbook language.
        </p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {LANGUAGES.map((l) => (
            <button
              key={l.code}
              onClick={() => setLanguage(l.code)}
              style={{
                padding: '8px 16px',
                borderRadius: 8,
                border: language === l.code ? '1px solid #6C63FF' : '1px solid #2A2A40',
                background: language === l.code ? 'rgba(108,99,255,0.12)' : 'transparent',
                color: language === l.code ? '#B8B4FF' : '#8080A8',
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              {l.label}
            </button>
          ))}
        </div>
      </Card>

      {/* Theme (P7-04 Young Learner) */}
      <Card padding={20} style={{ marginBottom: 16 }}>
        <h3 style={{ fontSize: 14, fontWeight: 600, color: '#A0A0C0', marginBottom: 6 }}>Theme</h3>
        <p style={{ fontSize: 12, color: '#606080', marginBottom: 12 }}>
          "Young Learner" uses larger fonts and a lighter palette for Classes 1–5.
        </p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {THEMES.map((t) => (
            <button
              key={t}
              onClick={() => setTheme(t)}
              style={{
                padding: '8px 16px',
                borderRadius: 8,
                border: theme === t ? '1px solid #6C63FF' : '1px solid #2A2A40',
                background: theme === t ? 'rgba(108,99,255,0.12)' : 'transparent',
                color: theme === t ? '#B8B4FF' : '#8080A8',
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              {t === 'Young Learner' ? '🎨 Young Learner' : t}
            </button>
          ))}
        </div>
      </Card>

      {/* Professor Name */}
      <Card padding={20} style={{ marginBottom: 16 }}>
        <h3 style={{ fontSize: 14, fontWeight: 600, color: '#A0A0C0', marginBottom: 6 }}>Professor Name</h3>
        <p style={{ fontSize: 12, color: '#606080', marginBottom: 12 }}>
          Rename your AI professor. This name appears in all lessons and conversations.
        </p>
        <input
          type="text"
          value={profName}
          onChange={(e) => setProfName(e.target.value)}
          maxLength={20}
          style={{
            padding: '8px 12px', borderRadius: 8, border: '1px solid #2A2A40',
            background: '#12121A', color: '#F0F0FF', fontSize: 14,
            width: '100%', outline: 'none', boxSizing: 'border-box',
          }}
          onFocus={(e) => (e.target.style.borderColor = '#6C63FF')}
          onBlur={(e)  => (e.target.style.borderColor = '#2A2A40')}
        />
      </Card>

      {/* Class (locked after onboarding) */}
      <Card padding={20} style={{ marginBottom: 16 }}>
        <h3 style={{ fontSize: 14, fontWeight: 600, color: '#A0A0C0', marginBottom: 6 }}>My Class</h3>
        {onboardingDone ? (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <div style={{
                padding: '6px 18px', borderRadius: 8, background: 'rgba(108,99,255,0.1)',
                border: '1px solid #6C63FF', color: '#B8B4FF', fontSize: 15, fontWeight: 700,
              }}>
                Class {storeClass}
              </div>
              <span style={{ fontSize: 11, color: '#404060' }}>🔒 Locked after joining</span>
            </div>
            <p style={{ fontSize: 12, color: '#404060', lineHeight: 1.5 }}>
              Your class is locked to protect your learning progress and mastery data.
              To change class, reset your profile from the About page.
            </p>
          </div>
        ) : (
          <div>
            <p style={{ fontSize: 12, color: '#606080', marginBottom: 12 }}>
              Used as the default class when selecting chapters.
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {[1,2,3,4,5,6,7,8,9,10,11,12].map((c) => (
                <button
                  key={c}
                  onClick={() => setClassNum(c)}
                  style={{
                    width: 40, height: 36, borderRadius: 8,
                    border: classNum === c ? '1px solid #6C63FF' : '1px solid #2A2A40',
                    background: classNum === c ? 'rgba(108,99,255,0.12)' : 'transparent',
                    color: classNum === c ? '#B8B4FF' : '#8080A8',
                    fontSize: 13, cursor: 'pointer',
                  }}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
        )}
      </Card>

      {/* AI Providers */}
      <Card padding={20} style={{ marginBottom: 16 }}>
        <h3 style={{ fontSize: 14, fontWeight: 600, color: '#A0A0C0', marginBottom: 4 }}>AI Providers</h3>
        <p style={{ fontSize: 12, color: '#8080A8' }}>Manage your Gemini / OpenAI / Anthropic keys via Onboarding</p>
      </Card>

      {/* Vault Manager (P7-01, P7-02) */}
      <VaultManager />

      {/* About */}
      <Card padding={20} style={{ marginBottom: 28 }}>
        <h3 style={{ fontSize: 14, fontWeight: 600, color: '#A0A0C0', marginBottom: 10 }}>About EduVex</h3>
        <div style={{ fontSize: 12, color: '#8080A8', lineHeight: 1.6, marginBottom: 12 }}>
          <div>Version <span style={{ color: '#F0F0FF' }}>1.0.0</span></div>
          <div>NCERT AI Tutor · Class 1–12 CBSE</div>
          <div style={{ marginTop: 6, color: '#404060' }}>Electron · React · FastAPI · LiteLLM · ChromaDB</div>
        </div>
        <button
          onClick={() => navigate('/about')}
          aria-label="View full About page"
          style={{
            background:   'transparent',
            border:       '1px solid #2A2A40',
            borderRadius: 6,
            color:        '#8080A8',
            fontSize:     12,
            padding:      '6px 14px',
            cursor:       'pointer',
          }}
          onMouseEnter={(e) => ((e.currentTarget as HTMLButtonElement).style.borderColor = '#6C63FF')}
          onMouseLeave={(e) => ((e.currentTarget as HTMLButtonElement).style.borderColor = '#2A2A40')}
        >
          View credits & licenses →
        </button>
      </Card>

      <Button variant="primary" onClick={save} style={{ minWidth: 140 }}>
        {saved ? '✓ Saved' : 'Save Changes'}
      </Button>
    </div>
  )
}
