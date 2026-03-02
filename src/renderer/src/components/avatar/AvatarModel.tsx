/**
 * AvatarModel — loads vex.glb if present, renders animated orb otherwise.
 *
 * GLB path: assets/avatar/vex.glb  (place a Ready Player Me .glb here)
 * Falls back to a glowing orb placeholder when the file is not found.
 */
import { useRef, useState, useEffect } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF, useAnimations } from '@react-three/drei'
import type * as THREE from 'three'
import { GestureController } from './GestureController'
import { LipsyncController } from './LipsyncController'
import type { GestureType } from './GestureController'

const GLB_PATH = '/assets/avatar/vex.glb'

// ── Fallback: glowing orb ────────────────────────────────────────────────────
function AvatarOrb({ speaking }: { speaking: boolean }) {
  const meshRef = useRef<THREE.Mesh>(null)

  useFrame((state) => {
    if (!meshRef.current) return
    const t = state.clock.elapsedTime
    const scale = speaking
      ? 1 + Math.sin(t * 8) * 0.06
      : 1 + Math.sin(t * 1.2) * 0.02
    meshRef.current.scale.setScalar(scale)
    meshRef.current.rotation.y = t * 0.4
  })

  return (
    <mesh ref={meshRef} position={[0, 0, 0]}>
      <sphereGeometry args={[0.55, 64, 64]} />
      <meshStandardMaterial
        color={speaking ? '#7C73FF' : '#6C63FF'}
        emissive={speaking ? '#4040CC' : '#3030AA'}
        emissiveIntensity={speaking ? 1.2 : 0.6}
        roughness={0.15}
        metalness={0.4}
      />
    </mesh>
  )
}

// ── Loaded .glb model ────────────────────────────────────────────────────────
function AvatarGlb({ path, speaking, gesture }: { path: string; speaking: boolean; gesture: GestureType }) {
  const { scene, animations } = useGLTF(path)
  const { mixer }             = useAnimations(animations, scene)

  // Collect skinned meshes for lipsync
  const skinnedMeshes: THREE.SkinnedMesh[] = []
  scene.traverse((child) => {
    if ((child as THREE.SkinnedMesh).isSkinnedMesh) {
      skinnedMeshes.push(child as THREE.SkinnedMesh)
    }
  })

  return (
    <>
      <primitive object={scene} position={[0, -1.0, 0]} scale={1.0} />
      <GestureController mixer={mixer} clips={animations} gesture={gesture} />
      <LipsyncController meshes={skinnedMeshes} speaking={speaking} />
    </>
  )
}

// ── Main export ──────────────────────────────────────────────────────────────
interface AvatarModelProps {
  speaking: boolean
  gesture:  GestureType
}

export function AvatarModel({ speaking, gesture }: AvatarModelProps) {
  const [glbAvailable, setGlbAvailable] = useState<boolean | null>(null)

  // Probe for the .glb file — verify both status AND content-type
  // (Vite dev server returns 200 + HTML for missing files via SPA fallback)
  useEffect(() => {
    fetch(GLB_PATH, { method: 'HEAD' })
      .then((r) => {
        if (!r.ok) return setGlbAvailable(false)
        const ct = r.headers.get('content-type') || ''
        // GLB files should be model/gltf-binary or application/octet-stream, never text/html
        setGlbAvailable(!ct.includes('text/html'))
      })
      .catch(() => setGlbAvailable(false))
  }, [])

  if (glbAvailable === null) return null         // still probing
  if (!glbAvailable)        return <AvatarOrb speaking={speaking} />

  return <AvatarGlb path={GLB_PATH} speaking={speaking} gesture={gesture} />
}
