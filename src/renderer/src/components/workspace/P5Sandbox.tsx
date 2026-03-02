/**
 * P5Sandbox — Phase 4 (OpenClaw generated simulations)
 * Runs AI-generated p5.js code safely inside a sandboxed iframe.
 * The code is injected via srcdoc (no filesystem access needed).
 */

interface P5SandboxProps {
  code?:    string    // p5.js sketch code from OpenClaw
  width?:   number | string
  height?:  number | string
  loading?: boolean   // show loading state while AI generates
}

function buildSrcdoc(sketchCode: string): string {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<script src="https://cdnjs.cloudflare.com/ajax/libs/p5.js/1.9.4/p5.min.js"></script>
<style>
  html,body{margin:0;padding:0;overflow:hidden;background:#0A0A0F}
  canvas{display:block}
  .p5-error{position:fixed;bottom:8px;left:8px;right:8px;color:#ff6b6b;font:12px monospace;background:rgba(0,0,0,0.8);padding:8px;border-radius:4px;z-index:999}
</style>
</head>
<body>
<script>
window.onerror=function(msg){var d=document.createElement('div');d.className='p5-error';d.textContent='⚠ '+msg;document.body.appendChild(d);if(typeof noLoop==='function')noLoop();return true};
${sketchCode}
</script>
</body>
</html>`
}

export function P5Sandbox({ code, width = '100%', height = 320, loading = false }: P5SandboxProps) {
  if (loading) {
    return (
      <div style={{
        width, height,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: '#0A0A0F', borderRadius: 8,
        color: '#6C63FF', fontSize: 13, gap: 8,
      }}>
        <div style={{
          width: 18, height: 18, borderRadius: '50%',
          border: '2px solid #2A2A40', borderTopColor: '#6C63FF',
          animation: 'spin 0.8s linear infinite',
        }} />
        OpenClaw is generating a simulation…
        <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
      </div>
    )
  }

  if (!code) {
    return (
      <div style={{
        width, height,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: '#0A0A0F', borderRadius: 8,
        color: '#404060', fontSize: 13,
      }}>
        No simulation generated yet
      </div>
    )
  }

  return (
    <iframe
      srcDoc={buildSrcdoc(code)}
      sandbox="allow-scripts"
      style={{ width, height, border: 'none', borderRadius: 8 }}
      title="p5.js Simulation"
    />
  )
}
