/**
 * QuickRevision — Phase 5
 * 10 flashcards (flip to reveal) + 10 MCQs for rapid exam prep.
 */
import { useState } from 'react'
import { Loader2, RotateCcw, CheckCircle, XCircle } from 'lucide-react'
import { Card } from '../components/ui/Card'
import { Badge } from '../components/ui/Badge'
import { useLessonStore } from '../store/lessonStore'
import { useStudentStore } from '../store/studentStore'

const FALLBACK_SUBJECTS = ['Mathematics', 'Science', 'Social Science', 'English', 'Hindi']

interface Flashcard  { front: string; back: string }
interface QuizQ      { question: string; options: { A: string; B: string; C: string; D: string }; answer: string; explanation: string }

export function QuickRevision() {
  const updateQuizResult = useLessonStore((s) => s.updateQuizResult)
  const storeClassNum    = useStudentStore((s) => s.classNum)
  const storeSubjects    = useStudentStore((s) => s.subjects)

  const SUBJECTS = storeSubjects.length > 0 ? storeSubjects : FALLBACK_SUBJECTS

  const [subject,  setSubject]  = useState(() => SUBJECTS[0] ?? 'Mathematics')
  const [chapter,  setChapter]  = useState(1)
  const [topic,    setTopic]    = useState('')
  const [loading,  setLoading]  = useState(false)
  const [error,    setError]    = useState<string | null>(null)

  const [flashcards, setFlashcards] = useState<Flashcard[]>([])
  const [flipped,    setFlipped]    = useState<Record<number, boolean>>({})

  const [questions,  setQuestions]  = useState<QuizQ[]>([])
  const [selected,   setSelected]   = useState<Record<number, string>>({})
  const [revealed,   setRevealed]   = useState<Record<number, boolean>>({})

  const [mode, setMode] = useState<'flashcards' | 'quiz'>('flashcards')

  const generate = async () => {
    setLoading(true)
    setError(null)
    setFlashcards([]); setFlipped({})
    setQuestions([]);  setSelected({}); setRevealed({})
    try {
      const res = await window.eduvex.revisionGenerate({ classNum: storeClassNum, subject, chapterIndex: chapter, topic })
      if (res?.ok) {
        setFlashcards(res.flashcards ?? [])
        setQuestions((res.questions ?? []) as QuizQ[])
      } else {
        setError(res?.error ?? 'Generation failed')
      }
    } catch (err) {
      setError(String(err))
    } finally {
      setLoading(false)
    }
  }

  const answerQuiz = (qi: number, opt: string) => {
    if (revealed[qi]) return
    const q = questions[qi]
    setSelected((p) => ({ ...p, [qi]: opt }))
    setRevealed((p) => ({ ...p, [qi]: true }))
    updateQuizResult(opt === q.answer)
  }

  const score = Object.entries(revealed).filter(([qi, shown]) => shown && selected[Number(qi)] === questions[Number(qi)]?.answer).length

  return (
    <div style={{ flex: 1, padding: 28, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Header */}
      <div>
        <h2 style={{ fontSize: 20, fontWeight: 700, color: '#F0F0FF', marginBottom: 4 }}>Quick Revision</h2>
        <p style={{ fontSize: 13, color: '#8080A8' }}>10 flashcards + 10 MCQs — rapid exam prep</p>
      </div>

      {/* Config row */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <select
          value={subject} onChange={(e) => setSubject(e.target.value)}
          style={{ padding: '7px 10px', borderRadius: 8, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', color: '#F0F0FF', fontSize: 13 }}
        >
          {SUBJECTS.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>

        <input
          type="number" min={1} max={15} value={chapter}
          onChange={(e) => setChapter(Number(e.target.value))}
          placeholder="Chapter #"
          style={{ width: 90, padding: '7px 10px', borderRadius: 8, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', color: '#F0F0FF', fontSize: 13 }}
        />

        <input
          value={topic} onChange={(e) => setTopic(e.target.value)}
          placeholder="Topic (optional)"
          style={{ flex: 1, minWidth: 120, padding: '7px 10px', borderRadius: 8, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', color: '#F0F0FF', fontSize: 13 }}
        />

        <button
          onClick={generate} disabled={loading}
          style={{ padding: '7px 20px', borderRadius: 8, border: 'none', cursor: loading ? 'not-allowed' : 'pointer', background: 'rgba(0,217,255,0.85)', color: '#000', fontWeight: 600, fontSize: 13 }}
        >
          {loading ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite', verticalAlign: 'middle' }} /> : 'Generate'}
        </button>
      </div>

      {/* Error */}
      {error && (
        <div style={{ padding: '12px 16px', borderRadius: 10, background: 'rgba(255,70,70,0.1)', border: '1px solid rgba(255,70,70,0.2)', color: '#FF9090', fontSize: 13 }}>
          {error}
        </div>
      )}

      {/* Mode switcher */}
      {(flashcards.length > 0 || questions.length > 0) && (
        <div style={{ display: 'flex', gap: 8 }}>
          {(['flashcards', 'quiz'] as const).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              style={{
                padding: '6px 18px', borderRadius: 20, border: '1px solid rgba(255,255,255,0.15)',
                background: mode === m ? 'rgba(0,217,255,0.2)' : 'rgba(255,255,255,0.04)',
                color: mode === m ? '#00D9FF' : '#C0C0E0', fontSize: 13, cursor: 'pointer', fontWeight: mode === m ? 600 : 400,
              }}
            >
              {m === 'flashcards' ? `Flashcards (${flashcards.length})` : `MCQ Quiz (${questions.length})`}
            </button>
          ))}
          {mode === 'quiz' && Object.keys(revealed).length === questions.length && questions.length > 0 && (
            <Badge variant="primary" style={{ marginLeft: 'auto', alignSelf: 'center' }}>
              {score}/{questions.length} correct
            </Badge>
          )}
        </div>
      )}

      {/* Flashcards */}
      {mode === 'flashcards' && flashcards.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 14 }}>
          {flashcards.map((fc, i) => (
            <div
              key={i}
              onClick={() => setFlipped((p) => ({ ...p, [i]: !p[i] }))}
              style={{ cursor: 'pointer', perspective: 600, height: 120 }}
            >
              <div style={{
                width: '100%', height: '100%',
                borderRadius: 12, padding: 16, boxSizing: 'border-box',
                background: flipped[i] ? 'rgba(0,217,255,0.12)' : 'rgba(255,255,255,0.05)',
                border: '1px solid rgba(255,255,255,0.1)',
                transition: 'background 0.25s', display: 'flex', alignItems: 'center', justifyContent: 'center',
                textAlign: 'center',
              }}>
                <div>
                  {!flipped[i] && <div style={{ fontSize: 10, color: '#8080A8', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 1 }}>Tap to flip</div>}
                  {flipped[i] && <div style={{ fontSize: 10, color: '#00D9FF', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 1 }}>Answer</div>}
                  <div style={{ fontSize: 13, color: '#F0F0FF', lineHeight: 1.5 }}>
                    {flipped[i] ? fc.back : fc.front}
                  </div>
                </div>
              </div>
            </div>
          ))}
          <button
            onClick={() => setFlipped({})}
            style={{ gridColumn: '1/-1', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '8px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'transparent', color: '#8080A8', fontSize: 13, cursor: 'pointer' }}
          >
            <RotateCcw size={14} /> Reset all flips
          </button>
        </div>
      )}

      {/* MCQ Quiz */}
      {mode === 'quiz' && questions.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {questions.map((q, qi) => (
            <Card key={qi} padding={18}>
              <div style={{ fontSize: 13, fontWeight: 600, color: '#F0F0FF', marginBottom: 14, lineHeight: 1.5 }}>
                {qi + 1}. {q.question}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {(['A', 'B', 'C', 'D'] as const).map((opt) => {
                  const isSelected = selected[qi] === opt
                  const isCorrect  = q.answer === opt
                  const show       = revealed[qi]
                  let bg = 'rgba(255,255,255,0.04)'
                  let border = 'rgba(255,255,255,0.1)'
                  let color  = '#C0C0E0'
                  if (show && isCorrect)           { bg = 'rgba(0,200,100,0.12)'; border = 'rgba(0,200,100,0.4)'; color = '#60FF90' }
                  else if (show && isSelected)     { bg = 'rgba(255,70,70,0.1)';  border = 'rgba(255,70,70,0.4)';  color = '#FF9090' }
                  return (
                    <button
                      key={opt}
                      onClick={() => answerQuiz(qi, opt)}
                      disabled={revealed[qi] as boolean}
                      style={{ padding: '8px 12px', borderRadius: 8, border: `1px solid ${border}`, background: bg, color, fontSize: 12, textAlign: 'left', cursor: revealed[qi] ? 'default' : 'pointer', transition: 'all 0.15s', display: 'flex', alignItems: 'center', gap: 8 }}
                    >
                      {show && isCorrect  && <CheckCircle size={12} />}
                      {show && isSelected && !isCorrect && <XCircle size={12} />}
                      <span><b>{opt}.</b> {q.options[opt]}</span>
                    </button>
                  )
                })}
              </div>
              {revealed[qi] && (
                <div style={{ marginTop: 12, padding: '8px 12px', borderRadius: 8, background: 'rgba(255,255,255,0.04)', fontSize: 12, color: '#A0A0C8', lineHeight: 1.6 }}>
                  {q.explanation}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
