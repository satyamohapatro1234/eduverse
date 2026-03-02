import { createContext, useContext, useEffect } from 'react'
import { useSettingsStore } from '../../store/settingsStore'

interface ThemeContextValue {
  theme: 'dark' | 'light'
}

const ThemeContext = createContext<ThemeContextValue>({ theme: 'dark' })

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const theme = useSettingsStore((s) => s.theme)

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    document.body.style.background = theme === 'dark' ? '#0A0A0F' : '#F8F7FF'
    document.body.style.color      = theme === 'dark' ? '#F0F0FF' : '#1A1A2E'
  }, [theme])

  return (
    <ThemeContext.Provider value={{ theme }}>
      {children}
    </ThemeContext.Provider>
  )
}

export const useTheme = () => useContext(ThemeContext)
