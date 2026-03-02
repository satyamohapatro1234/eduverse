/**
 * GeoGebraView — P3-02
 * Embeds GeoGebra via iframe (online CDN or local bundle).
 * Exposes imperative API via postMessage for director control.
 */
import { useRef, useImperativeHandle, forwardRef } from 'react'

export interface GeoGebraHandle {
  setExpression: (formula: string) => void
  setSlider: (varName: string, val: number) => void
  reset: () => void
}

interface GeoGebraViewProps {
  width?:  number | string
  height?: number | string
  config?: Record<string, unknown>  // GeoGebra applet params
}

const GEOGEBRA_SRC = 'https://www.geogebra.org/classic?lang=en'

export const GeoGebraView = forwardRef<GeoGebraHandle, GeoGebraViewProps>(
  function GeoGebraView({ width = '100%', height = '100%', config: _config = {} }, ref) {
    const iframeRef = useRef<HTMLIFrameElement>(null)

    const postCmd = (cmd: string) => {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ type: 'ggb', cmd }),
        '*',
      )
    }

    useImperativeHandle(ref, () => ({
      setExpression: (formula: string) => postCmd(`app.evalCommand(${JSON.stringify(formula)})`),
      setSlider: (varName: string, val: number) => postCmd(`app.setValue(${JSON.stringify(varName)}, ${val})`),
      reset: () => postCmd('app.reset()'),
    }))

    return (
      <iframe
        ref={iframeRef}
        src={GEOGEBRA_SRC}
        sandbox="allow-scripts allow-same-origin allow-popups"
        style={{
          width,
          height,
          border: 'none',
          borderRadius: 8,
          background: '#0A0A0F',
        }}
        title="GeoGebra"
        loading="lazy"
      />
    )
  },
)
