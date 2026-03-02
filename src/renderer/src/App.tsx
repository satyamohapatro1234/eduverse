import { HashRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom'
import { useEffect } from 'react'
import { AppShell } from './components/layout/AppShell'
import { Welcome } from './pages/Onboarding/Welcome'
import { ProfileSetup } from './pages/Onboarding/ProfileSetup'
import { NameProfessor } from './pages/Onboarding/NameProfessor'
import { ApiKeySetup } from './pages/Onboarding/ApiKeySetup'
import { SubjectSelect } from './pages/Onboarding/SubjectSelect'
import { VaultSync } from './pages/Onboarding/VaultSync'
import { Dashboard } from './pages/Dashboard'
import { Learn } from './pages/Learn'
import { Progress } from './pages/Progress'
import { Explore } from './pages/Explore'
import { Settings } from './pages/Settings'
import { QuickRevision } from './pages/QuickRevision'
import { About } from './pages/About'
import { PDFLesson } from './pages/PDFLesson'
import { useStudentStore } from './store/studentStore'

// ── Listens for native-menu navigation commands from the main process ─────────
function NavigationBridge() {
  const navigate = useNavigate()
  useEffect(() => {
    const unsub = window.eduvex.onNavigate((route: string) => navigate(route))
    return unsub
  }, [navigate])

  // Listen for "Reset Profile & Change Class" from native EduVex menu
  useEffect(() => {
    const unsub = window.eduvex.onResetProfile(() => {
      useStudentStore.getState().reset()
      localStorage.removeItem('eduvex_class')
      localStorage.removeItem('eduvex_lang')
      navigate('/')
    })
    return unsub
  }, [navigate])

  return null
}

function App(): React.JSX.Element {
  return (
    <HashRouter>
      <NavigationBridge />
      <Routes>
        {/* Onboarding flow — no shell, full-screen pages */}
        <Route path="/" element={<Welcome />} />
        <Route path="/onboarding/profile" element={<ProfileSetup />} />
        <Route path="/onboarding/professor" element={<NameProfessor />} />
        <Route path="/onboarding/apikeys" element={<ApiKeySetup />} />
        <Route path="/onboarding/subjects" element={<SubjectSelect />} />
        <Route path="/onboarding/sync" element={<VaultSync />} />

        {/* Main app — wrapped in 3-panel AppShell */}
        <Route element={<AppShell />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/learn" element={<Learn />} />
          <Route path="/progress" element={<Progress />} />
          <Route path="/explore" element={<Explore />} />
          <Route path="/revision" element={<QuickRevision />} />
          <Route path="/settings" element={<Settings />} />
        </Route>

        {/* Stand-alone pages */}
        <Route path="/about" element={<About />} />
        <Route path="/pdf-lesson" element={<PDFLesson />} />

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  )
}

export default App
