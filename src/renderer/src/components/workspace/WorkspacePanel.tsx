/**
 * WorkspacePanel — P3-01
 * Tab container for all 6 visualization tools.
 * Tabs: GeoGebra · Desmos · Mafs · PhET · p5.js · Whiteboard · Video
 *
 * The `tool` prop from a LessonStep.visualization.tool auto-selects the tab.
 * Students can also manually switch tabs.
 */
import { useState, useEffect, lazy, Suspense } from 'react'
import { motion, AnimatePresence } from 'framer-motion'

// ── Lazy load heavy iframes ───────────────────────────────────────────────────
const GeoGebraView       = lazy(() => import('./GeoGebraView').then(m => ({ default: m.GeoGebraView })))
const DesmosView         = lazy(() => import('./DesmosView').then(m => ({ default: m.DesmosView })))
const PhetEmbed          = lazy(() => import('./PhetEmbed').then(m => ({ default: m.PhetEmbed })))
const MafsCanvas         = lazy(() => import('./MafsCanvas').then(m => ({ default: m.MafsCanvas })))
const P5Sandbox          = lazy(() => import('./P5Sandbox').then(m => ({ default: m.P5Sandbox })))
const ExcalidrawBoard    = lazy(() => import('./ExcalidrawBoard').then(m => ({ default: m.ExcalidrawBoard })))
const ManimPlayer        = lazy(() => import('./ManimPlayer').then(m => ({ default: m.ManimPlayer })))
const MolstarViewer      = lazy(() => import('./MolstarViewer').then(m => ({ default: m.MolstarViewer })))

// ── Types ─────────────────────────────────────────────────────────────────────
type TabKey = 'geogebra' | 'desmos' | 'mafs' | 'phet' | 'p5' | 'whiteboard' | 'video' | 'molecule'

interface TabDef {
  key:   TabKey
  label: string
  emoji: string
}

const TABS: TabDef[] = [
  { key: 'geogebra',   label: 'GeoGebra',   emoji: '📐' },
  { key: 'desmos',     label: 'Desmos',      emoji: '📈' },
  { key: 'mafs',       label: 'Mafs',        emoji: '∫'  },
  { key: 'phet',       label: 'PhET Sim',    emoji: '⚗️' },
  { key: 'p5',         label: 'Simulation',  emoji: '🎮' },
  { key: 'whiteboard', label: 'Whiteboard',  emoji: '✏️' },
  { key: 'molecule',   label: 'Molecule',    emoji: '🧬' },
  { key: 'video',      label: 'Animation',   emoji: '🎬' },
]

// tool name from LessonStep.visualization.tool → tab key mapping
const TOOL_TO_TAB: Record<string, TabKey> = {
  geogebra:    'geogebra',
  desmos:      'desmos',
  mafs:        'mafs',
  phet:        'phet',
  phet_sim:    'phet',
  p5:          'p5',
  p5js:        'p5',
  manim:       'video',
  excalidraw:  'whiteboard',
  molecule:    'molecule',
  molstar:     'molecule',
  chemistry3d: 'molecule',
  biology3d:   'molecule',
}

// ── Props ──────────────────────────────────────────────────────────────────────
export interface WorkspacePanelProps {
  /** Tool requested by the lesson director (auto-selects tab) */
  activeTool?:   string
  /** Config object from lesson step visualization */
  toolConfig?:   Record<string, unknown>
  /** p5.js sketch code (from OpenClaw) */
  p5Code?:       string
  /** Whether OpenClaw is generating a sim */
  p5Loading?:    boolean
  /** Manim video base64 */
  manimB64?:     string
  /** PhET sim slug override from lesson */
  phetSlug?:     string
  /** Molecule name for MolstarViewer */
  molecule?:     string
  /** PDB ID override for MolstarViewer */
  pdbId?:        string
  /** SVG string from DiagramAgent */
  diagramSvg?:   string
  style?:        React.CSSProperties
}

// ── Component ─────────────────────────────────────────────────────────────────
export function WorkspacePanel({
  activeTool,
  toolConfig = {},
  p5Code,
  p5Loading = false,
  manimB64,
  phetSlug  = 'wave-interference',
  molecule,
  pdbId,
  style,
}: WorkspacePanelProps) {
  const requestedTab = activeTool ? (TOOL_TO_TAB[activeTool] ?? 'geogebra') : 'geogebra'
  const [activeTab, setActiveTab] = useState<TabKey>(requestedTab)

  // Auto-switch when lesson changes the active tool
  useEffect(() => {
    if (activeTool && TOOL_TO_TAB[activeTool]) {
      setActiveTab(TOOL_TO_TAB[activeTool])
    }
  }, [activeTool])

  return (
    <div style={{
      display:       'flex',
      flexDirection: 'column',
      background:    '#0A0A0F',
      border:        '1px solid #2A2A40',
      borderRadius:  12,
      overflow:      'hidden',
      ...style,
    }}>
      {/* ── Tab bar ────────────────────────────────────────────────────────── */}
      <div style={{
        display:    'flex',
        overflowX:  'auto',
        borderBottom: '1px solid #2A2A40',
        background: '#12121A',
        flexShrink: 0,
        scrollbarWidth: 'none',
      }}>
        {TABS.map((tab) => {
          const isActive = tab.key === activeTab
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              style={{
                padding:         '8px 14px',
                background:      'none',
                border:          'none',
                borderBottom:    isActive ? '2px solid #00D9FF' : '2px solid transparent',
                color:           isActive ? '#00D9FF' : '#8080A8',
                fontSize:        12,
                fontWeight:      isActive ? 700 : 400,
                cursor:          'pointer',
                whiteSpace:      'nowrap',
                display:         'flex',
                alignItems:      'center',
                gap:             5,
                transition:      'color 0.15s, border-color 0.15s',
                flexShrink:      0,
              }}
            >
              <span style={{ fontSize: 13 }}>{tab.emoji}</span>
              {tab.label}
            </button>
          )
        })}
      </div>

      {/* ── Tab content ────────────────────────────────────────────────────── */}
      <div style={{ flex: 1, position: 'relative', minHeight: 0 }}>
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            style={{ height: '100%' }}
          >
            <Suspense fallback={<LoadingPlaceholder label={activeTab} />}>
              {activeTab === 'geogebra'   && <GeoGebraView width="100%" height="100%" config={toolConfig} />}
              {activeTab === 'desmos'     && <DesmosView   width="100%" height="100%" />}
              {activeTab === 'mafs'       && <MafsCanvas   config={toolConfig as never} width="100%" height="100%" />}
              {activeTab === 'phet'       && <PhetEmbed    simSlug={phetSlug} width="100%" height="100%" />}
              {activeTab === 'p5'         && <P5Sandbox    code={p5Code} loading={p5Loading} width="100%" height="100%" />}
              {activeTab === 'whiteboard' && <ExcalidrawBoard width="100%" height="100%" />}
              {activeTab === 'molecule'   && <MolstarViewer molecule={molecule} pdbId={pdbId} width="100%" height="100%" />}
              {activeTab === 'video'      && <ManimPlayer  videoB64={manimB64} width="100%" height="100%" />}
            </Suspense>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  )
}

// ── Loading placeholder ────────────────────────────────────────────────────────
function LoadingPlaceholder({ label }: { label: string }) {
  return (
    <div style={{
      height:         '100%',
      display:        'flex',
      alignItems:     'center',
      justifyContent: 'center',
      color:          '#404060',
      fontSize:       13,
      gap:            8,
    }}>
      <div style={{
        width: 16, height: 16, borderRadius: '50%',
        border: '2px solid #2A2A40', borderTopColor: '#6C63FF',
        animation: 'wspin 0.8s linear infinite',
        flexShrink: 0,
      }} />
      Loading {label}…
      <style>{`@keyframes wspin{to{transform:rotate(360deg)}}`}</style>
    </div>
  )
}
