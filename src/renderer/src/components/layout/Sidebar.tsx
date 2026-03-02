import { useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { Home, BookOpen, BarChart2, Star, Settings, RotateCcw } from 'lucide-react'

const NAV = [
  { icon: Home,       label: 'Home',     path: '/dashboard' },
  { icon: BookOpen,   label: 'Learn',    path: '/learn' },
  { icon: BarChart2,  label: 'Progress', path: '/progress' },
  { icon: Star,       label: 'Explore',  path: '/explore' },
  { icon: RotateCcw,  label: 'Revision', path: '/revision' },
]

const focusRing: React.CSSProperties = {
  outline:       '2px solid #6C63FF',
  outlineOffset: '2px',
}

export function Sidebar() {
  const navigate  = useNavigate()
  const location  = useLocation()
  const [hovered, setHovered] = useState<string | null>(null)

  return (
    <nav
      className="flex flex-col items-center py-3 shrink-0"
      style={{
        width: 56,
        background: '#0A0A0F',
        borderRight: '1px solid #2A2A40',
      }}
      aria-label="Main navigation"
    >
      {/* Nav icons */}
      <ul
        className="flex flex-col gap-1 flex-1"
        role="list"
        style={{ listStyle: 'none', margin: 0, padding: 0 }}
      >
        {NAV.map(({ icon: Icon, label, path }) => {
          const isActive = location.pathname.startsWith(path)
          return (
            <li key={path} role="listitem">
              <button
                onClick={() => navigate(path)}
                onMouseEnter={() => setHovered(path)}
                onMouseLeave={() => setHovered(null)}
                title={label}
                aria-label={label}
                aria-current={isActive ? 'page' : undefined}
                className="relative flex items-center justify-center w-10 h-10 rounded-lg transition-all mx-[3px]"
                style={{
                  background: isActive ? 'rgba(108,99,255,0.15)' : hovered === path ? 'rgba(255,255,255,0.05)' : 'transparent',
                  color: isActive ? '#6C63FF' : '#8080A8',
                }}
                onFocus={(e) => Object.assign((e.currentTarget as HTMLButtonElement).style, focusRing)}
                onBlur={(e)  => { (e.currentTarget as HTMLButtonElement).style.outline = 'none' }}
              >
                <Icon size={18} aria-hidden="true" />
                {isActive && (
                  <span
                    className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full"
                    style={{ background: '#6C63FF' }}
                    aria-hidden="true"
                  />
                )}
              </button>
            </li>
          )
        })}
      </ul>

      {/* Settings at bottom */}
      <button
        onClick={() => navigate('/settings')}
        onMouseEnter={() => setHovered('settings')}
        onMouseLeave={() => setHovered(null)}
        title="Settings"
        aria-label="Settings"
        aria-current={location.pathname.startsWith('/settings') ? 'page' : undefined}
        className="flex items-center justify-center w-10 h-10 rounded-lg transition-all mx-[3px] mb-2"
        style={{
          color: hovered === 'settings' ? '#F0F0FF' : '#8080A8',
          background: hovered === 'settings' ? 'rgba(255,255,255,0.05)' : 'transparent',
        }}
        onFocus={(e) => Object.assign((e.currentTarget as HTMLButtonElement).style, focusRing)}
        onBlur={(e)  => { (e.currentTarget as HTMLButtonElement).style.outline = 'none' }}
      >
        <Settings size={18} aria-hidden="true" />
      </button>
    </nav>
  )
}
