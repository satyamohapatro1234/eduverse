/**
 * DesmosView — P3-03
 * Embeds Desmos graphing calculator via iframe.
 * Online mode: loads Desmos CDN inside srcdoc. Fully offline will bundle later.
 */
import { useRef, useImperativeHandle, forwardRef } from 'react'

export interface DesmosHandle {
  setExpression: (id: string, latex: string) => void
  clearAll: () => void
}

interface DesmosViewProps {
  width?:  number | string
  height?: number | string
}

// Desmos iframe HTML loaded into srcdoc
const DESMOS_HTML = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<script src="https://www.desmos.com/api/v1.7/calculator.js?apiKey=dcb31709b452b1cf9dc26972add0fda6"></script>
<style>html,body,#calc{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#0A0A0F}</style>
</head>
<body>
<div id="calc"></div>
<script>
var elt = document.getElementById('calc');
var calc = Desmos.GraphingCalculator(elt, {
  backgroundColor: '#0A0A0F',
  textColor: '#F0F0FF',
  border: false,
  keypad: true,
  expressions: true,
  settingsMenu: false,
  zoomButtons: true,
});
window.desmosCalc = calc;
window.addEventListener('message', function(e) {
  try {
    var msg = JSON.parse(e.data);
    if (msg.type === 'desmos') {
      if (msg.action === 'setExpr') {
        calc.setExpression({ id: msg.id, latex: msg.latex });
      } else if (msg.action === 'clearAll') {
        calc.setBlank();
      }
    }
  } catch(err) {}
});
</script>
</body>
</html>`

export const DesmosView = forwardRef<DesmosHandle, DesmosViewProps>(
  function DesmosView({ width = '100%', height = '100%' }, ref) {
    const iframeRef = useRef<HTMLIFrameElement>(null)

    const post = (data: object) => {
      iframeRef.current?.contentWindow?.postMessage(JSON.stringify(data), '*')
    }

    useImperativeHandle(ref, () => ({
      setExpression: (id: string, latex: string) => post({ type: 'desmos', action: 'setExpr', id, latex }),
      clearAll: () => post({ type: 'desmos', action: 'clearAll' }),
    }))

    return (
      <iframe
        ref={iframeRef}
        srcDoc={DESMOS_HTML}
        sandbox="allow-scripts allow-same-origin"
        style={{ width, height, border: 'none', borderRadius: 8 }}
        title="Desmos Calculator"
        loading="lazy"
      />
    )
  },
)
