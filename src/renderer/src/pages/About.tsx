/**
 * About — P8-26
 * App info page: version, credits, license blurb, open-source libs.
 * Accessible via /about route (linked from Settings).
 */
import { useState } from 'react'
import { motion } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, ExternalLink, AlertTriangle } from 'lucide-react'
import { useStudentStore } from '../store/studentStore'

const VERSION   = '1.0.0'
const BUILD_DATE = new Date().getFullYear()

const OPEN_SOURCE = [
  { name: 'Electron',          url: 'https://www.electronjs.org/'             },
  { name: 'React',             url: 'https://react.dev/'                      },
  { name: 'Vite',              url: 'https://vitejs.dev/'                     },
  { name: 'Three.js / R3F',    url: 'https://threejs.org/'                    },
  { name: 'Framer Motion',     url: 'https://www.framer.com/motion/'          },
  { name: 'FastAPI',           url: 'https://fastapi.tiangolo.com/'           },
  { name: 'ChromaDB',          url: 'https://www.trychroma.com/'              },
  { name: 'Ollama',            url: 'https://ollama.com/'                     },
  { name: 'LiteLLM',          url: 'https://litellm.ai/'                     },
  { name: 'Kokoro TTS',        url: 'https://huggingface.co/hexgrad/Kokoro-82M' },
  { name: 'Manim Community',   url: 'https://www.manim.community/'            },
  { name: 'PhET Interactive',  url: 'https://phet.colorado.edu/'              },
  { name: 'GeoGebra',          url: 'https://www.geogebra.org/'               },
  { name: 'Desmos',            url: 'https://www.desmos.com/'                 },
  { name: 'Excalidraw',        url: 'https://excalidraw.com/'                 },
  { name: 'Mol*',              url: 'https://molstar.org/'                    },
  { name: 'p5.js',             url: 'https://p5js.org/'                       },
  { name: 'Tailwind CSS',      url: 'https://tailwindcss.com/'                },
  { name: 'AutoGen',           url: 'https://microsoft.github.io/autogen/'    },
]

export function About() {
  const navigate = useNavigate()
  const resetStudent = useStudentStore((s) => s.reset)
  const studentName = useStudentStore((s) => s.name)
  const classNum = useStudentStore((s) => s.classNum)
  const [showResetConfirm, setShowResetConfirm] = useState(false)

  const openUrl = (url: string) => {
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  const handleReset = () => {
    resetStudent()
    localStorage.removeItem('eduvex_class')
    localStorage.removeItem('eduvex_lang')
    navigate('/')
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      style={{
        minHeight:    '100vh',
        background:   '#0A0A0F',
        color:        '#F0F0FF',
        padding:      40,
        overflowY:    'auto',
        fontFamily:   'var(--font-sans, system-ui, sans-serif)',
      }}
    >
      {/* Back button */}
      <button
        onClick={() => navigate(-1)}
        aria-label="Go back"
        style={{
          display:      'flex',
          alignItems:   'center',
          gap:          8,
          background:   'transparent',
          border:       'none',
          color:        '#8080A8',
          fontSize:     13,
          cursor:       'pointer',
          marginBottom: 32,
          padding:      0,
        }}
      >
        <ArrowLeft size={16} />
        Back
      </button>

      {/* Logo + Title */}
      <div style={{ textAlign: 'center', marginBottom: 40 }}>
        <div
          style={{
            fontSize:     48,
            fontWeight:   900,
            letterSpacing: '0.12em',
            background:   'linear-gradient(135deg, #6C63FF, #A78BFA)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            marginBottom: 8,
          }}
          aria-label="EduVex"
        >
          EDUVEX
        </div>
        <p style={{ color: '#8080A8', fontSize: 14, margin: 0 }}>
          NCERT AI Tutor · Class 1–12 CBSE · Offline-First
        </p>
        <p style={{ color: '#6060A0', fontSize: 12, marginTop: 6 }}>
          Version {VERSION} · © {BUILD_DATE} EduVex Team
        </p>
      </div>

      {/* Description */}
      <div
        style={{
          background:   '#12121F',
          border:       '1px solid #2A2A40',
          borderRadius: 12,
          padding:      24,
          maxWidth:     640,
          margin:       '0 auto 32px',
          fontSize:     14,
          lineHeight:   1.75,
          color:        '#C0C0D8',
        }}
      >
        <p style={{ margin: '0 0 12px' }}>
          EduVex is a free, open-source AI tutoring desktop application that brings
          personalised, interactive education to every Indian student — completely offline.
        </p>
        <p style={{ margin: 0 }}>
          Powered by a multi-agent AI system, EduVex adapts to your pace, explains
          concepts through visualisations, answers doubts in real-time, and tracks your
          mastery using Bayesian Knowledge Tracing — all on your own device.
        </p>
      </div>

      {/* Open-source credits */}
      <div style={{ maxWidth: 640, margin: '0 auto' }}>
        <h2
          style={{
            fontSize:     13,
            fontWeight:   700,
            color:        '#6060A0',
            letterSpacing: '0.12em',
            textTransform: 'uppercase',
            marginBottom: 16,
          }}
        >
          Built with Open-Source
        </h2>
        <div
          style={{
            display:             'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
            gap:                 8,
          }}
          role="list"
          aria-label="Open-source libraries used"
        >
          {OPEN_SOURCE.map((lib) => (
            <button
              key={lib.name}
              role="listitem"
              onClick={() => openUrl(lib.url)}
              aria-label={`Open ${lib.name} website`}
              style={{
                display:        'flex',
                alignItems:     'center',
                justifyContent: 'space-between',
                background:     '#0D0D1A',
                border:         '1px solid #2A2A40',
                borderRadius:   8,
                padding:        '8px 12px',
                cursor:         'pointer',
                color:          '#A0A0C0',
                fontSize:       12,
                textAlign:      'left',
                transition:     'border-color 0.15s',
              }}
              onMouseEnter={(e) => ((e.currentTarget as HTMLButtonElement).style.borderColor = '#6C63FF')}
              onMouseLeave={(e) => ((e.currentTarget as HTMLButtonElement).style.borderColor = '#2A2A40')}
            >
              <span>{lib.name}</span>
              <ExternalLink size={10} style={{ opacity: 0.5, flexShrink: 0 }} />
            </button>
          ))}
        </div>
      </div>

      {/* Reset Profile */}
      <div
        style={{
          background:   '#1A0A0A',
          border:       '1px solid #402020',
          borderRadius: 12,
          padding:      24,
          maxWidth:     640,
          margin:       '32px auto',
        }}
      >
        <h2
          style={{
            fontSize:     13,
            fontWeight:   700,
            color:        '#C06060',
            letterSpacing: '0.12em',
            textTransform: 'uppercase',
            marginBottom: 12,
            display:      'flex',
            alignItems:   'center',
            gap:          8,
          }}
        >
          <AlertTriangle size={14} />
          Reset Profile
        </h2>
        <p style={{ fontSize: 13, color: '#A08080', lineHeight: 1.6, marginBottom: 16 }}>
          Currently signed in as <strong style={{ color: '#F0C0C0' }}>{studentName || 'Student'}</strong> in{' '}
          <strong style={{ color: '#F0C0C0' }}>Class {classNum}</strong>.
          Resetting will clear your profile, class selection, and return you to onboarding.
          Your lesson progress in the database is preserved.
        </p>
        {!showResetConfirm ? (
          <button
            onClick={() => setShowResetConfirm(true)}
            style={{
              background:   'rgba(192,96,96,0.12)',
              border:       '1px solid #603030',
              borderRadius: 8,
              color:        '#E08080',
              fontSize:     13,
              fontWeight:   600,
              padding:      '8px 20px',
              cursor:       'pointer',
              transition:   'all 0.15s',
            }}
            onMouseEnter={(e) => {
              (e.currentTarget as HTMLButtonElement).style.background = 'rgba(192,96,96,0.25)'
              ;(e.currentTarget as HTMLButtonElement).style.borderColor = '#804040'
            }}
            onMouseLeave={(e) => {
              (e.currentTarget as HTMLButtonElement).style.background = 'rgba(192,96,96,0.12)'
              ;(e.currentTarget as HTMLButtonElement).style.borderColor = '#603030'
            }}
          >
            Reset Profile & Change Class
          </button>
        ) : (
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <span style={{ fontSize: 13, color: '#E08080', fontWeight: 500 }}>Are you sure?</span>
            <button
              onClick={handleReset}
              style={{
                background: '#802020',
                border: 'none',
                borderRadius: 8,
                color: '#FFF',
                fontSize: 13,
                fontWeight: 600,
                padding: '8px 20px',
                cursor: 'pointer',
              }}
            >
              Yes, Reset
            </button>
            <button
              onClick={() => setShowResetConfirm(false)}
              style={{
                background: 'transparent',
                border: '1px solid #402020',
                borderRadius: 8,
                color: '#A08080',
                fontSize: 13,
                padding: '8px 16px',
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>
          </div>
        )}
      </div>

      {/* NCERT disclaimer */}
      <p
        style={{
          maxWidth:   640,
          margin:     '32px auto 0',
          fontSize:   11,
          color:      '#404060',
          lineHeight: 1.6,
          textAlign:  'center',
        }}
      >
        NCERT textbook content is the property of the National Council of Educational
        Research and Training, Government of India. EduVex uses NCERT PDFs solely for
        educational, non-commercial purposes as permitted under fair use / educational
        exemption guidelines.
      </p>
    </motion.div>
  )
}
