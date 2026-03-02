import { useState, useMemo } from 'react'
import { motion } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { useStudentStore } from '../../store/studentStore'
import { OnboardingTitlebar } from '../../components/layout/OnboardingTitlebar'
import { getClass } from '../../../../shared/ncert-manifest'

export function SubjectSelect() {
  const navigate    = useNavigate()
  const setProfile  = useStudentStore((s) => s.setProfile)
  const classNum    = useStudentStore((s) => s.classNum)
  const storedName  = useStudentStore((s) => s.name)
  const language    = useStudentStore((s) => s.language)
  // Pull subjects from the manifest for the student's actual class
  const manifestSubjects = useMemo(() => {
    const cls = getClass(classNum)
    return cls?.subjects.map(s => ({ id: s.name, emoji: s.emoji, label: s.name })) ?? []
  }, [classNum])

  const [selected, setSelected] = useState<Set<string>>(() => {
    // Pre-select all manifest subjects by default
    const cls = getClass(classNum)
    return new Set(cls?.subjects.map(s => s.name) ?? ['Mathematics'])
  })

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })

  const handleNext = async () => {
    const subjects = [...selected]
    // Persist subjects to SQLite so getStudent() returns them on next launch
    await window.eduvex.saveStudent({ name: storedName, classNum, language, subjects })
    setProfile({ subjects })
    navigate('/onboarding/sync')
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
        <div style={{ marginBottom: 28 }}>
          <h2 style={{ fontSize: 20, fontWeight: 700, color: '#F0F0FF', marginBottom: 4 }}>Choose your subjects</h2>
          <p style={{ fontSize: 13, color: '#8080A8' }}>Step 4 of 5 · Class {classNum} · Select all that apply</p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 32 }}>
          {manifestSubjects.map(({ id, emoji, label }) => {
            const isOn = selected.has(id)
            return (
              <button
                key={id}
                onClick={() => toggle(id)}
                style={{
                  padding: '14px 16px',
                  borderRadius: 10,
                  border: isOn ? '1px solid #6C63FF' : '1px solid #2A2A40',
                  background: isOn ? 'rgba(108,99,255,0.1)' : '#12121A',
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'all 0.15s',
                }}
              >
                <div style={{ fontSize: 22, marginBottom: 4 }}>{emoji}</div>
                <div style={{ fontSize: 13, fontWeight: 600, color: isOn ? '#6C63FF' : '#F0F0FF' }}>{label}</div>
              </button>
            )
          })}
        </div>

        <Button
          variant="primary"
          size="lg"
          onClick={handleNext}
          disabled={selected.size === 0}
          style={{ width: '100%', justifyContent: 'center' }}
        >
          Continue → ({selected.size} subjects)
        </Button>
      </div>
    </motion.div>
  )
}
