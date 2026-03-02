/**
 * AvatarView — animated Vex avatar (CSS/SVG based).
 *
 * Uses the lightweight AnimatedAvatar (no WebGL) to avoid
 * context-loss errors when the vex.glb model isn't present.
 * When a .glb becomes available in the future, this can be
 * switched back to a Three.js Canvas.
 *
 * Props:
 *   speaking  — true when TTS audio is playing
 *   gesture   — 'idle' | 'talking' | 'thinking' | 'celebrate'
 */
import { AnimatedAvatar } from './AnimatedAvatar'
import type { GestureType } from './GestureController'

interface AvatarViewProps {
  speaking?: boolean
  gesture?:  GestureType
  style?:    React.CSSProperties
}

export function AvatarView({ speaking = false, style }: AvatarViewProps) {
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        background: 'radial-gradient(ellipse at center, rgba(108,99,255,0.08) 0%, transparent 70%)',
        ...style,
      }}
    >
      <AnimatedAvatar speaking={speaking} size={160} />
      <div style={{ fontSize: 11, color: 'rgba(160,160,200,0.6)', marginTop: 4 }}>Vex</div>
    </div>
  )
}
