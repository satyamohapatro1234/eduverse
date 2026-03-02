/**
 * useNetworkStatus — P8-09
 * Tracks online / offline state.
 * When the connection drops mid-lesson, consumers can seamlessly switch to
 * offline-only LLM paths (Ollama phi3:mini) and disable cloud escalation.
 *
 * Usage:
 *   const { online } = useNetworkStatus()
 */
import { useState, useEffect } from 'react'

export interface NetworkStatus {
  /** true = device has a network connection */
  online: boolean
}

export function useNetworkStatus(): NetworkStatus {
  const [online, setOnline] = useState<boolean>(() => navigator.onLine)

  useEffect(() => {
    const handleOnline  = () => setOnline(true)
    const handleOffline = () => setOnline(false)

    window.addEventListener('online',  handleOnline)
    window.addEventListener('offline', handleOffline)

    return () => {
      window.removeEventListener('online',  handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  return { online }
}
