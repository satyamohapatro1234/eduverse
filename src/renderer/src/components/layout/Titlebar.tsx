import { Sun, Moon } from 'lucide-react'
import { useSettingsStore } from '../../store/settingsStore'

interface TitlebarProps {
  title?: string
  subtitle?: string
}

/**
 * Titlebar — lightweight branding bar.
 * Window controls (min/max/close) are handled by the native OS frame.
 * The native Electron menu (File, Go To, View, Window) provides navigation and reload.
 */
export function Titlebar({ title = 'EduVex', subtitle }: TitlebarProps) {
  const theme    = useSettingsStore((s) => s.theme)
  const setTheme = useSettingsStore((s) => s.setTheme)
  const isDark   = theme === 'dark'
  const toggleTheme = () => setTheme(isDark ? 'light' : 'dark')

  return (
    <div
      className="flex items-center justify-between h-8 px-4 shrink-0"
      style={{ background: isDark ? '#0A0A0F' : '#F8F7FF', borderBottom: '1px solid #2A2A40' }}
      role="banner"
    >
      {/* Left — brand */}
      <div className="flex items-center gap-3">
        <span
          className="text-sm font-bold tracking-widest"
          style={{ color: '#6C63FF', letterSpacing: '0.15em' }}
          aria-label="EduVex"
        >
          {title.toUpperCase()}
        </span>
        {subtitle && (
          <>
            <span style={{ color: '#2A2A40' }}>·</span>
            <span className="text-xs" style={{ color: '#8080A8' }}>
              {subtitle}
            </span>
          </>
        )}
      </div>

      {/* Right — theme toggle only (window controls come from native frame) */}
      <div className="flex items-center">
        <button
          onClick={toggleTheme}
          className="flex items-center justify-center w-8 h-8 transition-colors"
          style={{ color: '#8080A8', background: 'transparent', border: 'none', borderRadius: 4, cursor: 'pointer' }}
          onMouseEnter={(e) => ((e.currentTarget as HTMLButtonElement).style.color = '#F0F0FF')}
          onMouseLeave={(e) => ((e.currentTarget as HTMLButtonElement).style.color = '#8080A8')}
          title={isDark ? 'Switch to Light theme' : 'Switch to Dark theme'}
          aria-label={isDark ? 'Switch to Light theme' : 'Switch to Dark theme'}
          aria-pressed={!isDark}
        >
          {isDark ? <Sun size={14} /> : <Moon size={14} />}
        </button>
      </div>
    </div>
  )
}
