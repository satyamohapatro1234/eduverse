/**
 * PhetEmbed — P3-04
 * Embeds PhET HTML5 simulations in an iframe.
 * Supports any PhET simulation by URL slug.
 * Popular sims for physics/chemistry are listed in PHET_SIMS.
 * P8-08 — If the iframe fails to load within 10 s (network error / offline),
 *          a p5.js-themed fallback UI is shown with a retry button.
 */
import { useState, useEffect, useRef } from 'react'

interface PhetEmbedProps {
  simSlug:     string  // e.g. "gravity-and-orbits", "wave-interference"
  width?:      number | string
  height?:     number | string
  /** Called when PhET fails so the parent can swap in a p5 sim */
  onFallback?: (slug: string) => void
}

// Map director tool configs to PhET URLs
export const PHET_SIMS: Record<string, string> = {
  // Physics
  'gravity-and-orbits':    'gravity-and-orbits',
  'wave-interference':     'wave-interference',
  'electric-hockey':       'electric-hockey',
  'forces-and-motion':     'forces-and-motion-basics',
  'projectile-motion':     'projectile-motion',
  'states-of-matter':      'states-of-matter',
  'gas-properties':        'gas-properties',
  'capacitor-lab':         'capacitor-lab-basics',
  'ohms-law':              'ohms-law',
  'circuit-construction':  'circuit-construction-kit-dc',
  // Chemistry
  'molecule-shapes':       'molecule-shapes',
  'acid-base-solutions':   'acid-base-solutions',
  'atomic-interactions':   'atomic-interactions',
  'balancing-equations':   'balancing-chemical-equations',
  'build-a-molecule':      'build-a-molecule',
  // Math
  'graphing-lines':        'graphing-lines',
  'area-model-algebra':    'area-model-algebra',
  'fractions-intro':       'fractions-intro',
  // Biology
  'natural-selection':     'natural-selection',
  'membrane-channels':     'membrane-channels',
  // Default fallback
  'default':               'wave-interference',
}

export function PhetEmbed({ simSlug, width = '100%', height = '100%', onFallback }: PhetEmbedProps) {
  const slug     = PHET_SIMS[simSlug] ?? simSlug
  const phetUrl  = `https://phet.colorado.edu/sims/html/${slug}/latest/${slug}_en.html`
  const [loaded,  setLoaded]  = useState(false)
  const [failed,  setFailed]  = useState(false)
  const [retries, setRetries] = useState(0)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Reset state whenever the slug changes
  useEffect(() => {
    setLoaded(false)
    setFailed(false)
    timerRef.current = setTimeout(() => {
      setFailed(true)
      onFallback?.(slug)
    }, 10_000)
    return () => { if (timerRef.current) clearTimeout(timerRef.current) }
  }, [slug, retries])  // retries forces a remount of the iframe on retry

  const handleLoad = () => {
    if (timerRef.current) clearTimeout(timerRef.current)
    setLoaded(true)
    setFailed(false)
  }

  const handleRetry = () => {
    setFailed(false)
    setLoaded(false)
    setRetries((r) => r + 1)
  }

  if (failed) {
    return (
      <div
        style={{
          width,
          height,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#0D0D1A',
          borderRadius: 8,
          border: '1px solid #2A2A40',
          gap: 16,
          padding: 24,
          textAlign: 'center',
        }}
        role="alert"
        aria-live="assertive"
      >
        <span style={{ fontSize: 40 }}>⚗️</span>
        <p style={{ color: '#8080A8', fontSize: 14, margin: 0 }}>
          PhET simulation couldn't load.
          <br />
          Check your internet connection or try the p5.js simulation tab.
        </p>
        <button
          onClick={handleRetry}
          style={{
            background: '#6C63FF',
            color: '#fff',
            border: 'none',
            borderRadius: 6,
            padding: '8px 20px',
            cursor: 'pointer',
            fontSize: 13,
          }}
          aria-label="Retry loading PhET simulation"
        >
          Retry
        </button>
      </div>
    )
  }

  return (
    <div style={{ position: 'relative', width, height }}>
      {!loaded && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: '#0D0D1A',
            borderRadius: 8,
            color: '#8080A8',
            fontSize: 13,
          }}
          aria-label="Loading PhET simulation"
        >
          Loading simulation…
        </div>
      )}
      <iframe
        key={retries}
        src={phetUrl}
        allow="fullscreen"
        sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
        style={{
          width: '100%',
          height: '100%',
          border: 'none',
          borderRadius: 8,
          background: '#0A0A0F',
          visibility: loaded ? 'visible' : 'hidden',
        }}
        title={`PhET: ${simSlug}`}
        loading="lazy"
        onLoad={handleLoad}
        aria-label={`PhET simulation: ${simSlug}`}
      />
    </div>
  )
}
