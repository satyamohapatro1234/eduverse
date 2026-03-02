/**
 * GestureController — animation state machine for the Vex avatar.
 * Exported type GestureType is used across avatar components.
 *
 * Phase 2: drives Three.js AnimationMixer clips when a .glb is loaded.
 * Falls back gracefully when no animation clips are present.
 */
import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import type * as THREE from 'three'

export type GestureType = 'idle' | 'talking' | 'thinking' | 'celebrate' | 'dancing' | 'clapping'

interface GestureControllerProps {
  mixer:   THREE.AnimationMixer | null
  clips:   THREE.AnimationClip[]
  gesture: GestureType
}

// Map gesture names to clip names expected in the .glb
const CLIP_MAP: Record<GestureType, string> = {
  idle:      'Idle',
  talking:   'Talking',
  thinking:  'Thinking',
  celebrate: 'Celebrate',
  // Young Learner P7-04 — mapped to celebrate if the .glb lacks dedicated clips
  dancing:   'Dancing',
  clapping:  'Clapping',
}

export function GestureController({ mixer, clips, gesture }: GestureControllerProps) {
  const activeAction = useRef<THREE.AnimationAction | null>(null)

  useEffect(() => {
    if (!mixer || clips.length === 0) return

    const targetName  = CLIP_MAP[gesture]
    // Fall back to Celebrate clip if Dancing/Clapping not present in this .glb
    const targetClip  =
      clips.find((c) => c.name === targetName) ??
      clips.find((c) => c.name === 'Celebrate') ??
      clips[0]
    const nextAction  = mixer.clipAction(targetClip)

    if (activeAction.current && activeAction.current !== nextAction) {
      activeAction.current.fadeOut(0.3)
    }

    nextAction.reset().fadeIn(0.3).play()
    activeAction.current = nextAction

    return () => {
      nextAction.fadeOut(0.2)
    }
  }, [gesture, mixer, clips])

  // Advance the mixer each frame
  useFrame((_state, delta) => {
    mixer?.update(delta)
  })

  return null
}
