/**
 * useContextBridge — P3-08
 * Polls the active workspace visualization state every 500ms
 * and sends it to the Teacher Agent so it can adapt explanations.
 *
 * Usage:
 *   const { state, startBridge, stopBridge } = useContextBridge(activeTool, toolConfig)
 *
 * The state is sent via IPC channel WORKSPACE_STATE which forwards
 * the snapshot to the Python /context/update endpoint.
 */
import { useEffect, useRef, useCallback, useState } from 'react'

export interface WorkspaceState {
  /** Which tool is currently active */
  tool:         string
  /** Timestamp of the snapshot */
  ts:           number
  /** Tool-specific state */
  data:         Record<string, unknown>
  /** True while student is interacting (mouse/touch detected) */
  interacting:  boolean
}

interface ContextBridgeReturn {
  /** Latest captured workspace state */
  state:       WorkspaceState | null
  /** Start polling the workspace */
  startBridge: () => void
  /** Stop polling */
  stopBridge:  () => void
  active:      boolean
}

/**
 * Reads current workspace state from the active tool and
 * sends it to the Teacher Agent via IPC every 500ms.
 */
export function useContextBridge(
  activeTool:  string | undefined,
  toolConfig:  Record<string, unknown> = {},
): ContextBridgeReturn {
  const [state, setState]   = useState<WorkspaceState | null>(null)
  const [active, setActive] = useState(false)
  const timerRef            = useRef<ReturnType<typeof setInterval> | null>(null)
  const interactingRef      = useRef(false)

  // Track interaction state from mousemove/touchstart
  useEffect(() => {
    const onInteract = () => { interactingRef.current = true }
    window.addEventListener('mousemove', onInteract, { passive: true })
    window.addEventListener('touchstart', onInteract, { passive: true })
    // Reset after 2 seconds of no movement
    const idle = setInterval(() => { interactingRef.current = false }, 2000)
    return () => {
      window.removeEventListener('mousemove', onInteract)
      window.removeEventListener('touchstart', onInteract)
      clearInterval(idle)
    }
  }, [])

  const capture = useCallback((): WorkspaceState => {
    // Build a snapshot of the current tool's known state
    const snapshot: WorkspaceState = {
      tool:        activeTool ?? 'none',
      ts:          Date.now(),
      interacting: interactingRef.current,
      data:        {
        ...toolConfig,
        // Extra data per tool type
        ...(activeTool === 'desmos'    ? { note: 'Desmos graph active' } : {}),
        ...(activeTool === 'geogebra'  ? { note: 'GeoGebra canvas active' } : {}),
        ...(activeTool === 'phet'      ? { note: 'PhET simulation active' } : {}),
        ...(activeTool === 'mafs'      ? { note: 'Math canvas active' } : {}),
        ...(activeTool === 'p5'        ? { note: 'Interactive simulation active' } : {}),
        ...(activeTool === 'molecule'  ? { note: '3D molecule viewer active' } : {}),
        ...(activeTool === 'whiteboard'? { note: 'Whiteboard active' } : {}),
      },
    }
    return snapshot
  }, [activeTool, toolConfig])

  const startBridge = useCallback(() => {
    if (timerRef.current) return  // already running
    setActive(true)
    timerRef.current = setInterval(() => {
      const snapshot = capture()
      setState(snapshot)
      // Send to IPC → Python Teacher Agent (fire-and-forget)
      try {
        // Only send when student is actively interacting to avoid spam
        if (snapshot.interacting && window.eduvex?.sendWorkspaceState) {
          window.eduvex.sendWorkspaceState(snapshot)
        }
      } catch {
        // IPC not wired yet — silent fail
      }
    }, 500)
  }, [capture])

  const stopBridge = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
    setActive(false)
    setState(null)
  }, [])

  // Auto-start/stop when activeTool changes
  useEffect(() => {
    if (activeTool) {
      startBridge()
    } else {
      stopBridge()
    }
    return stopBridge
  }, [activeTool, startBridge, stopBridge])

  return { state, startBridge, stopBridge, active }
}
