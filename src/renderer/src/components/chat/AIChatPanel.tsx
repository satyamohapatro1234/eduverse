import { useState, useRef, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useLocation } from 'react-router-dom'
import { useStudentStore } from '../../store/studentStore'
import { useLessonStore } from '../../store/lessonStore'
import { COLORS } from '../../../../shared/constants'
import { MessageCircle, X, Send, Loader2 } from 'lucide-react'

/* ── Types ─────────────────────────────────────────────────────────────── */
interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: number
}

/* ── Route → readable page name ────────────────────────────────────────── */
function pageNameFromRoute(pathname: string): string {
  if (pathname.startsWith('/learn'))      return 'lesson'
  if (pathname.startsWith('/dashboard'))  return 'dashboard'
  if (pathname.startsWith('/quiz'))       return 'quiz'
  if (pathname.startsWith('/explore'))    return 'explore'
  if (pathname.startsWith('/revision'))   return 'revision'
  if (pathname.startsWith('/vault'))      return 'vault'
  if (pathname.startsWith('/pdf-lesson')) return 'pdf-lesson'
  if (pathname.startsWith('/settings'))   return 'settings'
  if (pathname.startsWith('/onboarding')) return 'onboarding'
  return 'app'
}

/* ────────────────────────────────────────────────────────────────────────
 *  AIChatPanel — persistent floating chat accessible from every page
 * ──────────────────────────────────────────────────────────────────────── */
export function AIChatPanel() {
  const location       = useLocation()
  const professorName  = useStudentStore((s) => s.professorName)
  const studentName    = useStudentStore((s) => s.name)
  const classNum       = useStudentStore((s) => s.classNum)
  const language       = useStudentStore((s) => s.language)
  const subjects       = useStudentStore((s) => s.subjects)

  // Lesson context (if user is on learn page)
  const lessonSubject  = useLessonStore((s) => s.subject)
  const chapterTitle   = useLessonStore((s) => s.chapterTitle)
  const stepContent    = useLessonStore((s) => s.steps[s.currentStepIndex]?.content ?? '')

  const [open, setOpen]         = useState(false)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput]       = useState('')
  const [sending, setSending]   = useState(false)
  const [unread, setUnread]     = useState(0)
  const scrollRef               = useRef<HTMLDivElement>(null)
  const inputRef                = useRef<HTMLTextAreaElement>(null)

  /* Scroll to bottom whenever messages change */
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages])

  /* Focus input when panel opens */
  useEffect(() => {
    if (open) {
      setUnread(0)
      setTimeout(() => inputRef.current?.focus(), 200)
    }
  }, [open])

  /* Build context based on current page */
  const buildContext = useCallback(() => {
    const ctx: Record<string, unknown> = {
      page: pageNameFromRoute(location.pathname),
    }
    if (lessonSubject) ctx.subject = lessonSubject
    if (chapterTitle) ctx.chapter = chapterTitle
    if (stepContent && stepContent.length < 2000) ctx.stepContent = stepContent
    if (subjects.length > 0) ctx.enrolledSubjects = subjects
    return ctx
  }, [location.pathname, lessonSubject, chapterTitle, stepContent, subjects])

  /* Send message to AI */
  const handleSend = useCallback(async () => {
    const text = input.trim()
    if (!text || sending) return

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: Date.now(),
    }
    setMessages((prev) => [...prev, userMsg])
    setInput('')
    setSending(true)

    // Build history (last 20 messages for context window)
    const history = [...messages, userMsg].slice(-20).map((m) => ({
      role: m.role,
      content: m.content,
    }))

    try {
      const res = await window.eduvex?.aiChat?.({
        message:       text,
        context:       buildContext(),
        history,
        professorName: professorName || 'Vex',
        studentName:   studentName || undefined,
        classNum:      classNum || undefined,
        language:      language || 'en',
      })

      const reply = res?.ok && res.reply
        ? res.reply
        : "I'm having trouble connecting right now. Please try again in a moment!"

      const aiMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: reply,
        timestamp: Date.now(),
      }
      setMessages((prev) => [...prev, aiMsg])
      if (!open) setUnread((n) => n + 1)
    } catch {
      const errMsg: ChatMessage = {
        id: `e-${Date.now()}`,
        role: 'assistant',
        content: "Sorry, I couldn't reach the AI server. Make sure the backend is running!",
        timestamp: Date.now(),
      }
      setMessages((prev) => [...prev, errMsg])
    } finally {
      setSending(false)
    }
  }, [input, sending, messages, open, buildContext, professorName, studentName, classNum, language])

  /* Handle Enter key (Shift+Enter for newline) */
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  return (
    <>
      {/* ── Floating chat bubble ──────────────────────────────────────── */}
      <AnimatePresence>
        {!open && (
          <motion.button
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0, opacity: 0 }}
            whileHover={{ scale: 1.1 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => setOpen(true)}
            style={{
              position: 'fixed', bottom: 24, right: 24, zIndex: 9999,
              width: 56, height: 56, borderRadius: '50%',
              background: `linear-gradient(135deg, ${COLORS.primary}, #8B5CF6)`,
              border: 'none', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: '0 4px 20px rgba(108,99,255,0.4)',
            }}
            aria-label={`Chat with ${professorName}`}
          >
            <MessageCircle size={24} color="white" />
            {unread > 0 && (
              <span style={{
                position: 'absolute', top: -4, right: -4,
                width: 20, height: 20, borderRadius: '50%',
                background: COLORS.error, color: 'white',
                fontSize: 11, fontWeight: 700,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                {unread}
              </span>
            )}
          </motion.button>
        )}
      </AnimatePresence>

      {/* ── Chat panel ────────────────────────────────────────────────── */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 30, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 30, scale: 0.95 }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            style={{
              position: 'fixed', bottom: 24, right: 24, zIndex: 9999,
              width: 380, height: 520,
              borderRadius: 16,
              background: COLORS.surface,
              border: `1px solid ${COLORS.border}`,
              boxShadow: '0 8px 40px rgba(0,0,0,0.5)',
              display: 'flex', flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            {/* Header */}
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              padding: '12px 16px',
              borderBottom: `1px solid ${COLORS.border}`,
              background: COLORS.surfaceElevated,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{
                  width: 32, height: 32, borderRadius: '50%',
                  background: `linear-gradient(135deg, ${COLORS.primary}, #8B5CF6)`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 14, color: 'white', fontWeight: 700,
                }}>
                  {(professorName || 'V')[0].toUpperCase()}
                </div>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: COLORS.textPrimary }}>
                    {professorName || 'Vex'}
                  </div>
                  <div style={{ fontSize: 11, color: COLORS.textSecondary }}>
                    AI Professor · {pageNameFromRoute(location.pathname)}
                  </div>
                </div>
              </div>
              <button
                onClick={() => setOpen(false)}
                style={{
                  background: 'none', border: 'none', cursor: 'pointer',
                  color: COLORS.textSecondary, padding: 4, lineHeight: 0,
                }}
                aria-label="Close chat"
              >
                <X size={18} />
              </button>
            </div>

            {/* Messages area */}
            <div
              ref={scrollRef}
              style={{
                flex: 1, overflowY: 'auto', padding: '12px 14px',
                display: 'flex', flexDirection: 'column', gap: 10,
              }}
            >
              {messages.length === 0 && (
                <div style={{
                  textAlign: 'center', color: COLORS.textSecondary,
                  fontSize: 13, padding: '40px 16px', lineHeight: 1.6,
                }}>
                  <div style={{ fontSize: 28, marginBottom: 8 }}>💬</div>
                  Ask {professorName} anything about your studies!
                  <br />
                  <span style={{ fontSize: 11, color: COLORS.textDisabled }}>
                    {professorName} knows what page you&apos;re on and can help with your current lesson.
                  </span>
                </div>
              )}
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  style={{
                    display: 'flex',
                    justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start',
                  }}
                >
                  <div style={{
                    maxWidth: '85%',
                    padding: '10px 14px',
                    borderRadius: msg.role === 'user'
                      ? '14px 14px 4px 14px'
                      : '14px 14px 14px 4px',
                    background: msg.role === 'user'
                      ? `linear-gradient(135deg, ${COLORS.primary}, #8B5CF6)`
                      : COLORS.surfaceElevated,
                    color: msg.role === 'user' ? 'white' : COLORS.textPrimary,
                    fontSize: 13, lineHeight: 1.55,
                    wordBreak: 'break-word',
                    border: msg.role === 'assistant' ? `1px solid ${COLORS.border}` : 'none',
                  }}>
                    {msg.content}
                  </div>
                </div>
              ))}
              {sending && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0' }}>
                  <motion.div
                    animate={{ rotate: 360 }}
                    transition={{ repeat: Infinity, duration: 1, ease: 'linear' }}
                  >
                    <Loader2 size={16} color={COLORS.textSecondary} />
                  </motion.div>
                  <span style={{ fontSize: 12, color: COLORS.textSecondary }}>
                    {professorName} is thinking...
                  </span>
                </div>
              )}
            </div>

            {/* Input area */}
            <div style={{
              padding: '10px 12px',
              borderTop: `1px solid ${COLORS.border}`,
              background: COLORS.surfaceElevated,
              display: 'flex', alignItems: 'flex-end', gap: 8,
            }}>
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={`Ask ${professorName} anything...`}
                rows={1}
                style={{
                  flex: 1, resize: 'none',
                  background: COLORS.bg,
                  border: `1px solid ${COLORS.border}`,
                  borderRadius: 10, padding: '10px 14px',
                  color: COLORS.textPrimary, fontSize: 13,
                  outline: 'none', lineHeight: 1.4,
                  maxHeight: 100, overflowY: 'auto',
                  fontFamily: 'inherit',
                }}
                onInput={(e) => {
                  const el = e.currentTarget
                  el.style.height = 'auto'
                  el.style.height = `${Math.min(el.scrollHeight, 100)}px`
                }}
              />
              <button
                onClick={handleSend}
                disabled={!input.trim() || sending}
                style={{
                  width: 36, height: 36, borderRadius: 10,
                  background: input.trim() && !sending
                    ? `linear-gradient(135deg, ${COLORS.primary}, #8B5CF6)`
                    : COLORS.border,
                  border: 'none', cursor: input.trim() && !sending ? 'pointer' : 'default',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  transition: 'background 0.2s',
                  flexShrink: 0,
                }}
                aria-label="Send message"
              >
                <Send size={16} color={input.trim() && !sending ? 'white' : COLORS.textDisabled} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
