import { useState } from 'react'
import { motion } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { Key, Eye, EyeOff, CheckCircle2, XCircle } from 'lucide-react'
import { OnboardingTitlebar } from '../../components/layout/OnboardingTitlebar'

const PROVIDERS = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    description: 'Free tier available · Recommended',
    url: 'https://aistudio.google.com/app/apikey',
    badge: 'recommended' as const,
  },
  {
    id: 'openai',
    name: 'OpenAI',
    description: 'GPT-4o · Paid',
    url: 'https://platform.openai.com/api-keys',
    badge: null,
  },
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    description: 'Claude 3.5 Sonnet · Paid',
    url: 'https://console.anthropic.com/',
    badge: null,
  },
]

type TestState = 'idle' | 'testing' | 'ok' | 'error'

export function ApiKeySetup() {
  const navigate = useNavigate()
  const [keys, setKeys]     = useState<Record<string, string>>({})
  const [shown, setShown]   = useState<Record<string, boolean>>({})
  const [tests, setTests]   = useState<Record<string, TestState>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)

  const handleTest = async (id: string) => {
    const key = keys[id]
    if (!key?.trim()) return
    setTests((prev) => ({ ...prev, [id]: 'testing' }))
    setErrors((prev) => ({ ...prev, [id]: '' }))
    await window.eduvex.saveKey(id, key)
    const result = await window.eduvex.testKey(id)
    setTests((prev) => ({ ...prev, [id]: result.ok ? 'ok' : 'error' }))
    if (!result.ok && result.error) {
      setErrors((prev) => ({ ...prev, [id]: result.error as string }))
    }
  }

  const handleFinish = async () => {
    setSaving(true)
    for (const [provider, key] of Object.entries(keys)) {
      if (key?.trim()) await window.eduvex.saveKey(provider, key)
    }
    navigate('/onboarding/subjects')
  }

  return (
    <motion.div
      initial={{ opacity: 0, x: 40 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.4 }}
      style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 48 }}
    >
      <OnboardingTitlebar />
      <div style={{ width: '100%', maxWidth: 520 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
          <div style={{ width: 40, height: 40, borderRadius: 10, background: 'rgba(108,99,255,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Key size={20} color="#6C63FF" />
          </div>
          <div>
            <h2 style={{ fontSize: 20, fontWeight: 700, color: '#F0F0FF' }}>API Keys</h2>
            <p style={{ fontSize: 13, color: '#8080A8' }}>Step 3 of 5 · Optional for offline mode</p>
          </div>
        </div>

        <p style={{ fontSize: 13, color: '#404060', marginBottom: 24, lineHeight: 1.6 }}>
          EduVex works 100% offline with local AI. Add API keys for better explanations of complex topics.
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 32 }}>
          {PROVIDERS.map(({ id, name, description, badge }) => (
            <div
              key={id}
              style={{ padding: 16, borderRadius: 10, border: '1px solid #2A2A40', background: '#12121A' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 14, fontWeight: 600, color: '#F0F0FF' }}>{name}</span>
                    {badge === 'recommended' && <Badge variant="success">Free</Badge>}
                  </div>
                  <span style={{ fontSize: 12, color: '#8080A8' }}>{description}</span>
                </div>
                {tests[id] === 'ok' && <CheckCircle2 size={18} color="#22D3A0" />}
                {tests[id] === 'error' && <XCircle size={18} color="#FF4F6A" />}
              </div>

              {/* Show error message when test fails */}
              {tests[id] === 'error' && errors[id] && (
                <p style={{ fontSize: 11, color: '#FF4F6A', margin: '4px 0 6px', lineHeight: 1.4 }}>
                  {errors[id]}
                </p>
              )}

              <div style={{ display: 'flex', gap: 8 }}>
                <div style={{ flex: 1, position: 'relative' }}>
                  <input
                    type={shown[id] ? 'text' : 'password'}
                    placeholder="Paste your API key here…"
                    value={keys[id] ?? ''}
                    onChange={(e) => {
                      setKeys((prev) => ({ ...prev, [id]: e.target.value }))
                      setTests((prev) => ({ ...prev, [id]: 'idle' }))
                    }}
                    style={{
                      width: '100%',
                      padding: '8px 36px 8px 12px',
                      borderRadius: 8,
                      border: '1px solid #2A2A40',
                      background: '#0A0A0F',
                      color: '#F0F0FF',
                      fontSize: 13,
                      outline: 'none',
                    }}
                    onFocus={(e) => (e.target.style.borderColor = '#6C63FF')}
                    onBlur={(e)  => (e.target.style.borderColor = '#2A2A40')}
                  />
                  <button
                    onClick={() => setShown((prev) => ({ ...prev, [id]: !prev[id] }))}
                    style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#8080A8', cursor: 'pointer' }}
                  >
                    {shown[id] ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleTest(id)}
                  disabled={!keys[id]?.trim()}
                  loading={tests[id] === 'testing'}
                  style={{ whiteSpace: 'nowrap' }}
                >
                  Test
                </Button>
              </div>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 12 }}>
          <Button variant="ghost" size="lg" onClick={() => navigate('/onboarding/subjects')} style={{ flex: 1, justifyContent: 'center' }}>
            Skip for now
          </Button>
          <Button variant="primary" size="lg" onClick={handleFinish} loading={saving} style={{ flex: 1, justifyContent: 'center' }}>
            Continue →
          </Button>
        </div>
      </div>
    </motion.div>
  )
}
