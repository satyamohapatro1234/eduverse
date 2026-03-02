/**
 * LipsyncController — drives jaw / viseme morph targets on the avatar mesh
 * based on the `speaking` boolean from TTS state.
 *
 * Phase 2: pulses the "jawOpen" morph target while speaking.
 * Phase 4 upgrade: replace with real phoneme-timed visemes from audio analysis.
 */
import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import type * as THREE from 'three'

interface LipsyncControllerProps {
  meshes:   THREE.SkinnedMesh[]
  speaking: boolean
}

const JAW_MORPH_NAMES = ['jawOpen', 'mouthOpen', 'viseme_aa', 'A']   // common morph names in RPM / Mixamo avatars

export function LipsyncController({ meshes, speaking }: LipsyncControllerProps) {
  const tRef   = useRef(0)
  const active = useRef(speaking)

  useEffect(() => {
    active.current = speaking
    if (!speaking) {
      // Reset jaw closed when TTS stops
      meshes.forEach((mesh) => {
        if (!mesh.morphTargetDictionary || !mesh.morphTargetInfluences) return
        JAW_MORPH_NAMES.forEach((name) => {
          const idx = mesh.morphTargetDictionary![name]
          if (idx !== undefined) mesh.morphTargetInfluences![idx] = 0
        })
      })
    }
  }, [speaking, meshes])

  useFrame((_state, delta) => {
    if (!active.current) return
    tRef.current += delta
    // Simple sinusoidal jaw animation at ~4 Hz while TTS is active
    const val = Math.max(0, Math.sin(tRef.current * 4 * Math.PI) * 0.5 + 0.15)
    meshes.forEach((mesh) => {
      if (!mesh.morphTargetDictionary || !mesh.morphTargetInfluences) return
      JAW_MORPH_NAMES.forEach((name) => {
        const idx = mesh.morphTargetDictionary![name]
        if (idx !== undefined) mesh.morphTargetInfluences![idx] = val
      })
    })
  })

  return null
}
