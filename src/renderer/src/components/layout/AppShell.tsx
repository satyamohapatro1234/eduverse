import { Outlet } from 'react-router-dom'
import { Titlebar } from './Titlebar'
import { Sidebar } from './Sidebar'
import { AIChatPanel } from '../chat/AIChatPanel'
import { useLessonStore } from '../../store/lessonStore'
import { useNetworkStatus } from '../../hooks/useNetworkStatus'

export function AppShell() {
  const { subject, chapterTitle } = useLessonStore()
  const { online } = useNetworkStatus()

  const subtitle = subject && chapterTitle ? `${subject} · ${chapterTitle}` : undefined

  return (
    <div
      className="flex flex-col"
      style={{ height: '100vh', width: '100vw', background: '#0A0A0F', overflow: 'hidden' }}
    >
      {/* Custom titlebar */}
      <Titlebar subtitle={subtitle} />

      {/* P8-09: Offline indicator banner */}
      {!online && (
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          style={{
            background:   '#2A1A00',
            borderBottom: '1px solid #5A3A00',
            color:        '#FFA040',
            fontSize:     12,
            padding:      '4px 16px',
            textAlign:    'center',
            letterSpacing: '0.03em',
          }}
        >
          ⚡ Offline — using on-device AI (Ollama phi3:mini)
        </div>
      )}

      {/* Body — sidebar + content */}
      <div className="flex flex-1 overflow-hidden" style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
        <Sidebar />

        {/* Main content area — Outlet renders current page */}
        <div className="flex flex-1 overflow-hidden" style={{ display: 'flex', flex: 1, overflow: 'hidden', flexDirection: 'column' }}>
          <Outlet />
        </div>
      </div>

      {/* Persistent AI Chat — floating on all pages */}
      <AIChatPanel />
    </div>
  )
}
