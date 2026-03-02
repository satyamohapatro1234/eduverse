import { useState } from 'react'
import { motion } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { useStudentStore } from '../../store/studentStore'
import { User } from 'lucide-react'
import { OnboardingTitlebar } from '../../components/layout/OnboardingTitlebar'

const CLASSES = Array.from({ length: 12 }, (_, i) => i + 1)
const LANGUAGES = [
  { code: 'en', label: 'English',  flag: '🇬🇧' },
  { code: 'hi', label: 'हिंदी',   flag: '🇮🇳' },
  { code: 'ta', label: 'தமிழ்',   flag: '🌟' },
  { code: 'te', label: 'తెలుగు',  flag: '🌟' },
] as const

export function ProfileSetup() {
  const navigate  = useNavigate()
  const setProfile = useStudentStore((s) => s.setProfile)

  const [name,     setName]     = useState('')
  const [classNum, setClassNum] = useState(9)
  const [language, setLanguage] = useState<'en' | 'hi' | 'ta' | 'te'>('en')
  const [saving,   setSaving]   = useState(false)

  const handleNext = async () => {
    if (!name.trim()) return
    setSaving(true)
    const result = await window.eduvex.saveStudent({ name, classNum, language, subjects: [] })
    if (result.ok) {
      setProfile({ name, classNum, language, id: result.id ?? null })
      navigate('/onboarding/professor')   // ← meet the AI professor next
    }
    setSaving(false)
  }

  return (
    <motion.div
      initial={{ opacity: 0, x: 40 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.4 }}
      style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 48 }}
    >
      <OnboardingTitlebar />
      <div style={{ width: '100%', maxWidth: 480 }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 32 }}>
          <div style={{ width: 40, height: 40, borderRadius: 10, background: 'rgba(108,99,255,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <User size={20} color="#6C63FF" />
          </div>
          <div>
            <h2 style={{ fontSize: 20, fontWeight: 700, color: '#F0F0FF' }}>Set up your profile</h2>
            <p style={{ fontSize: 13, color: '#8080A8' }}>Step 1 of 5</p>
          </div>
        </div>

        {/* Name */}
        <div style={{ marginBottom: 24 }}>
          <label style={{ display: 'block', fontSize: 13, color: '#8080A8', marginBottom: 8 }}>Your name</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Arjun"
            onKeyDown={(e) => e.key === 'Enter' && handleNext()}
            style={{
              width: '100%',
              padding: '10px 14px',
              borderRadius: 8,
              border: '1px solid #2A2A40',
              background: '#12121A',
              color: '#F0F0FF',
              fontSize: 15,
              outline: 'none',
            }}
            onFocus={(e) => (e.target.style.borderColor = '#6C63FF')}
            onBlur={(e)  => (e.target.style.borderColor = '#2A2A40')}
          />
        </div>

        {/* Class selector */}
        <div style={{ marginBottom: 24 }}>
          <label style={{ display: 'block', fontSize: 13, color: '#8080A8', marginBottom: 8 }}>Your class</label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 8 }}>
            {CLASSES.map((c) => (
              <button
                key={c}
                onClick={() => setClassNum(c)}
                style={{
                  padding: '10px 0',
                  borderRadius: 8,
                  border: classNum === c ? '1px solid #6C63FF' : '1px solid #2A2A40',
                  background: classNum === c ? 'rgba(108,99,255,0.15)' : '#12121A',
                  color: classNum === c ? '#6C63FF' : '#8080A8',
                  fontWeight: classNum === c ? 600 : 400,
                  fontSize: 14,
                  cursor: 'pointer',
                  transition: 'all 0.15s',
                }}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        {/* Language */}
        <div style={{ marginBottom: 36 }}>
          <label style={{ display: 'block', fontSize: 13, color: '#8080A8', marginBottom: 8 }}>Teaching language</label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {LANGUAGES.map(({ code, label, flag }) => (
              <button
                key={code}
                onClick={() => setLanguage(code)}
                style={{
                  padding: '12px 16px',
                  borderRadius: 10,
                  border: language === code ? '1px solid #6C63FF' : '1px solid #2A2A40',
                  background: language === code ? 'rgba(108,99,255,0.1)' : '#12121A',
                  color: language === code ? '#6C63FF' : '#8080A8',
                  fontSize: 14,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  transition: 'all 0.15s',
                }}
              >
                <span style={{ fontSize: 20 }}>{flag}</span>
                {label}
              </button>
            ))}
          </div>
        </div>

        <Button
          variant="primary"
          size="lg"
          onClick={handleNext}
          disabled={!name.trim()}
          loading={saving}
          style={{ width: '100%', justifyContent: 'center' }}
        >
          Continue →
        </Button>
      </div>
    </motion.div>
  )
}
