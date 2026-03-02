/**
 * MafsCanvas — P3-05
 * React-based math visualization using the Mafs library.
 * Director sends a config JSON → this renders live math objects.
 */
import { Mafs, Coordinates, Plot, Point, Vector } from 'mafs'
import 'mafs/core.css'

export interface MafsConfig {
  viewBox?:     { x: [number, number]; y: [number, number] }
  functions?:   Array<{ expr: string; color?: string }>
  points?:      Array<{ x: number; y: number; label?: string; color?: string }>
  vectors?:     Array<{ tail: [number, number]; tip: [number, number]; color?: string }>
  showAxes?:    boolean
}

interface MafsCanvasProps {
  config?:  MafsConfig
  width?:   number | string
  height?:  number | string
}

// Safe eval of simple math expression strings for Mafs Plot.OfX
function makeFn(expr: string): ((x: number) => number) | null {
  try {
    // Restrict to safe math: numbers, operators, Math.* calls, x variable
    if (/[^0-9x+\-*/^().Math\s]/.test(expr.replace(/Math\.\w+/g, ''))) return null
    // eslint-disable-next-line no-new-func
    const fn = new Function('x', `"use strict"; return (${expr
      .replace(/\^/g, '**')
      .replace(/Math\./g, 'Math.')
    })`)
    fn(0) // test call
    return fn as (x: number) => number
  } catch {
    return null
  }
}

const COLORS: Record<string, string> = {
  indigo: '#6C63FF',
  cyan:   '#00D9FF',
  green:  '#22D3A0',
  amber:  '#FFAA00',
  red:    '#FF4F6A',
  white:  '#F0F0FF',
}

export function MafsCanvas({ config = {}, width = '100%', height = 320 }: MafsCanvasProps) {
  const {
    viewBox = { x: [-5, 5], y: [-4, 4] },
    functions = [{ expr: 'x', color: 'indigo' }],
    points = [],
    vectors = [],
    showAxes = true,
  } = config

  return (
    <div style={{ width, height, borderRadius: 8, overflow: 'hidden' }}>
      <Mafs
        viewBox={{ x: viewBox.x, y: viewBox.y }}
        preserveAspectRatio={false}
        height={typeof height === 'number' ? height : 320}
      >
        {showAxes && <Coordinates.Cartesian />}

        {functions.map((f, i) => {
          const fn = makeFn(f.expr)
          if (!fn) return null
          const color = COLORS[f.color ?? 'indigo'] ?? COLORS.indigo
          return <Plot.OfX key={i} y={fn} color={color} />
        })}

        {points.map((p, i) => (
          <Point key={i} x={p.x} y={p.y} color={COLORS[p.color ?? 'cyan'] ?? COLORS.cyan} />
        ))}

        {vectors.map((v, i) => (
          <Vector key={i} tail={v.tail} tip={v.tip} color={COLORS[v.color ?? 'amber'] ?? COLORS.amber} />
        ))}
      </Mafs>
    </div>
  )
}
