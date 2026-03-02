/**
 * AnimatedAvatar — CSS/SVG animated professor avatar
 *
 * Used when Three.js/WebGL is unavailable.
 * Shows a glowing animated robot face that:
 *  - Blinks its eyes randomly
 *  - Opens/closes its mouth in sync with `speaking`
 *  - Has an idle floating animation
 *  - Looks great even as a 2D element
 */

import { useEffect, useRef, useState } from 'react'

interface AnimatedAvatarProps {
  speaking?: boolean
  style?: React.CSSProperties
  size?: number
}

export function AnimatedAvatar({ speaking = false, style, size = 160 }: AnimatedAvatarProps) {
  const [blink, setBlink] = useState(false)
  const [mouthOpen, setMouthOpen] = useState(0) // 0-4 mouth height
  const blinkTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mouthTimer = useRef<ReturnType<typeof setInterval> | null>(null)

  // Random blink every 2–5 seconds
  useEffect(() => {
    const scheduleBlink = () => {
      const delay = 2000 + Math.random() * 3000
      blinkTimer.current = setTimeout(() => {
        setBlink(true)
        setTimeout(() => setBlink(false), 150)
        scheduleBlink()
      }, delay)
    }
    scheduleBlink()
    return () => { if (blinkTimer.current) clearTimeout(blinkTimer.current) }
  }, [])

  // Animate mouth when speaking
  useEffect(() => {
    if (speaking) {
      let t = 0
      mouthTimer.current = setInterval(() => {
        t += 0.3
        setMouthOpen(Math.abs(Math.sin(t * 4)) * 4 + (Math.random() > 0.5 ? 0 : 1))
      }, 80)
    } else {
      if (mouthTimer.current) clearInterval(mouthTimer.current)
      setMouthOpen(0)
    }
    return () => { if (mouthTimer.current) clearInterval(mouthTimer.current) }
  }, [speaking])

  const scale = size / 160

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '100%',
        height: '100%',
        ...style,
      }}
    >
      <div
        style={{
          width: size,
          height: size,
          position: 'relative',
          animation: 'avatarFloat 3s ease-in-out infinite',
          filter: speaking
            ? 'drop-shadow(0 0 18px rgba(108,99,255,0.9))'
            : 'drop-shadow(0 0 10px rgba(108,99,255,0.5))',
          transition: 'filter 0.3s',
        }}
      >
        <svg
          viewBox="0 0 160 160"
          width={size}
          height={size}
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Defs: gradients */}
          <defs>
            <radialGradient id="bodyGrad" cx="50%" cy="40%" r="60%">
              <stop offset="0%" stopColor="#8B82FF" />
              <stop offset="100%" stopColor="#3B35CC" />
            </radialGradient>
            <radialGradient id="faceGrad" cx="50%" cy="40%" r="55%">
              <stop offset="0%" stopColor="#1A1A35" />
              <stop offset="100%" stopColor="#0E0E28" />
            </radialGradient>
            <radialGradient id="eyeGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#00DDFF" stopOpacity="1" />
              <stop offset="100%" stopColor="#0066CC" stopOpacity="0.6" />
            </radialGradient>
            <filter id="glow">
              <feGaussianBlur stdDeviation="2.5" result="coloredBlur" />
              <feMerge>
                <feMergeNode in="coloredBlur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Outer glow ring (pulses when speaking) */}
          <circle
            cx="80" cy="80" r="74"
            fill="none"
            stroke={speaking ? 'rgba(108,99,255,0.5)' : 'rgba(108,99,255,0.15)'}
            strokeWidth={speaking ? 3 : 1.5}
            style={{ transition: 'stroke 0.3s, stroke-width 0.3s' }}
          />

          {/* Main head body */}
          <circle cx="80" cy="80" r="62" fill="url(#bodyGrad)" />

          {/* Inner face plate */}
          <circle cx="80" cy="82" r="52" fill="url(#faceGrad)" />

          {/* Antenna */}
          <line x1="80" y1="18" x2="80" y2="30" stroke="#6C63FF" strokeWidth={4} strokeLinecap="round" />
          <circle cx="80" cy="14" r="6" fill={speaking ? '#FF6FC8' : '#6C63FF'} filter="url(#glow)" style={{ transition: 'fill 0.2s' }}>
            {speaking && (
              <animate attributeName="r" values="5;7;5" dur="0.6s" repeatCount="indefinite" />
            )}
          </circle>

          {/* Left eye */}
          <ellipse
            cx="58" cy="72"
            rx="10"
            ry={blink ? 1 : 10}
            fill="url(#eyeGlow)"
            filter="url(#glow)"
            style={{ transition: 'ry 0.08s' }}
          />
          {/* Left eye inner pupil */}
          {!blink && (
            <circle cx="60" cy="71" r="3" fill="white" opacity={0.7} />
          )}

          {/* Right eye */}
          <ellipse
            cx="102" cy="72"
            rx="10"
            ry={blink ? 1 : 10}
            fill="url(#eyeGlow)"
            filter="url(#glow)"
            style={{ transition: 'ry 0.08s' }}
          />
          {/* Right eye inner pupil */}
          {!blink && (
            <circle cx="104" cy="71" r="3" fill="white" opacity={0.7} />
          )}

          {/* Nose dot */}
          <circle cx="80" cy="87" r="2.5" fill="rgba(108,99,255,0.6)" />

          {/* Mouth */}
          <rect
            x={68}
            y={96}
            width={24}
            height={Math.max(3, mouthOpen * scale * 3 + 3)}
            rx={4}
            fill={speaking ? '#B0ACFF' : 'rgba(108,99,255,0.4)'}
            style={{ transition: 'height 0.06s, fill 0.2s' }}
          />

          {/* Cheek indicators (cyan dots) */}
          <circle cx="44" cy="82" r="4" fill="rgba(0,220,255,0.3)" />
          <circle cx="116" cy="82" r="4" fill="rgba(0,220,255,0.3)" />

          {/* Neck */}
          <rect x="70" y="140" width="20" height="10" rx="4" fill="url(#bodyGrad)" />

          {/* Ear circles */}
          <circle cx="17" cy="80" r="8" fill="url(#bodyGrad)" />
          <circle cx="17" cy="80" r="4" fill="rgba(0,220,255,0.4)" />
          <circle cx="143" cy="80" r="8" fill="url(#bodyGrad)" />
          <circle cx="143" cy="80" r="4" fill="rgba(0,220,255,0.4)" />
        </svg>
      </div>

      <style>{`
        @keyframes avatarFloat {
          0%, 100% { transform: translateY(0px); }
          50%       { transform: translateY(-8px); }
        }
      `}</style>
    </div>
  )
}
