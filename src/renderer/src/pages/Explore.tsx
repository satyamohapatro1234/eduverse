import { useState, useRef } from 'react'
import { Search, BookOpen, Loader2, ChevronRight, Zap } from 'lucide-react'
import { Card } from '../components/ui/Card'
import { Badge } from '../components/ui/Badge'
import { useStudentStore } from '../store/studentStore'

interface Source {
  text:      string
  subject?:  string
  class_num?: number
  chapter?:  string
}

const SUGGESTIONS = [
  'What is photosynthesis?',
  'Explain Newton\'s 3rd law',
  'What are real numbers?',
  'How does the heart pump blood?',
  'What is the periodic table?',
]

export function Explore() {
  const classNum  = useStudentStore((s) => s.classNum)
  const [query,    setQuery]    = useState('')
  const [loading,  setLoading]  = useState(false)
  const [answer,   setAnswer]   = useState<string | null>(null)
  const [sources,  setSources]  = useState<Source[]>([])
  const [error,    setError]    = useState<string | null>(null)
  const [agentMode, setAgentMode] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const handleAsk = async (q = query) => {
    const trimmed = q.trim()
    if (!trimmed) return
    setLoading(true)
    setAnswer(null)
    setSources([])
    setError(null)
    try {
      if (agentMode) {
        // Agentic mode — AutoGen AssistantAgent with 9 tools
        const res = await window.eduvex.openclawAgent({ task: trimmed, subject: 'General', context: `Class ${classNum}` })
        if (res?.ok) {
          setAnswer(res.response ?? '')
          if (res.tool_calls?.length) {
            setSources(res.tool_calls.map((t) => ({ text: `Tool used: ${t}` })))
          }
        } else {
          setError(res?.error ?? 'Agent failed')
        }
      } else {
        const res = await window.eduvex.exploreAsk({ query: trimmed, classNum })
        if (res?.ok) {
          setAnswer(res.answer ?? '')
          setSources((res.sources as Source[]) ?? [])
        } else {
          setError(res?.error ?? 'Failed to get answer')
        }
      }
    } catch (err) {
      setError(String(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{ flex: 1, padding: 28, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 700, color: '#F0F0FF', marginBottom: 4 }}>Free Explore</h2>
          <p style={{ fontSize: 13, color: '#8080A8' }}>
            {agentMode ? 'Agentic mode — AutoGen with 9 tools' : 'Ask anything from your NCERT curriculum — powered by local RAG'}
          </p>
        </div>
        <button
          onClick={() => setAgentMode((v) => !v)}
          title={agentMode ? 'Switch to RAG mode' : 'Switch to Agentic mode (AutoGen)'}
          style={{
            display: 'flex', alignItems: 'center', gap: 6,
            padding: '6px 14px', borderRadius: 8, border: `1px solid ${agentMode ? '#6C63FF' : 'rgba(255,255,255,0.15)'}`,
            background: agentMode ? 'rgba(108,99,255,0.15)' : 'transparent',
            color: agentMode ? '#B8B4FF' : '#8080A8', fontSize: 12, cursor: 'pointer', fontWeight: agentMode ? 600 : 400,
          }}
        >
          <Zap size={13} /> {agentMode ? 'Agent ON' : 'Agent OFF'}
        </button>
      </div>

      {/* Search bar */}
      <div style={{ position: 'relative' }}>
        <Search size={16} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: '#8080A8' }} />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleAsk()}
          placeholder="Ask a question from any NCERT chapter..."
          style={{
            width: '100%', boxSizing: 'border-box',
            padding: '11px 120px 11px 38px',
            background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.12)',
            borderRadius: 10, color: '#F0F0FF', fontSize: 14,
            outline: 'none', transition: 'border-color 0.2s',
          }}
          onFocus={(e) => { e.currentTarget.style.borderColor = 'rgba(0,217,255,0.5)' }}
          onBlur={(e) => { e.currentTarget.style.borderColor = 'rgba(255,255,255,0.12)' }}
        />
        <button
          onClick={() => handleAsk()}
          disabled={loading || !query.trim()}
          style={{
            position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)',
            padding: '6px 16px', borderRadius: 7, border: 'none', cursor: loading ? 'not-allowed' : 'pointer',
            background: loading ? 'rgba(0,217,255,0.2)' : 'rgba(0,217,255,0.85)',
            color: '#000', fontSize: 13, fontWeight: 600,
          }}
        >
          {loading ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : 'Ask'}
        </button>
      </div>

      {/* Suggestion chips */}
      {!answer && !loading && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              onClick={() => { setQuery(s); handleAsk(s) }}
              style={{
                padding: '5px 12px', borderRadius: 20, border: '1px solid rgba(255,255,255,0.12)',
                background: 'rgba(255,255,255,0.04)', color: '#C0C0E0', fontSize: 12, cursor: 'pointer',
              }}
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {/* Error */}
      {error && (
        <div style={{ padding: '12px 16px', borderRadius: 10, background: 'rgba(255,70,70,0.1)', border: '1px solid rgba(255,70,70,0.2)', color: '#FF9090', fontSize: 13 }}>
          {error}
        </div>
      )}

      {/* Answer card */}
      {(loading || answer) && (
        <Card padding={20}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            <BookOpen size={16} style={{ color: '#00D9FF' }} />
            <span style={{ fontSize: 13, fontWeight: 600, color: '#00D9FF' }}>Answer</span>
          </div>
          {loading ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#8080A8', fontSize: 13 }}>
              <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} />
              Searching vault and generating answer...
            </div>
          ) : (
            <p style={{ fontSize: 14, color: '#E0E0F0', lineHeight: 1.7, margin: 0, whiteSpace: 'pre-wrap' }}>{answer}</p>
          )}
        </Card>
      )}

      {/* Sources */}
      {sources.length > 0 && (
        <div>
          <div style={{ fontSize: 12, color: '#8080A8', marginBottom: 8, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 1 }}>
            Sources from vault
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {sources.slice(0, 3).map((src, i) => (
              <Card key={i} padding={14}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <ChevronRight size={12} style={{ color: '#8080A8' }} />
                  {src.subject && <Badge variant="muted">{src.subject}</Badge>}
                  {src.class_num && <Badge variant="muted">Class {src.class_num}</Badge>}
                </div>
                <p style={{ fontSize: 12, color: '#B0B0C8', lineHeight: 1.6, margin: 0 }}>
                  {src.text?.slice(0, 200)}{(src.text?.length ?? 0) > 200 ? '…' : ''}
                </p>
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

