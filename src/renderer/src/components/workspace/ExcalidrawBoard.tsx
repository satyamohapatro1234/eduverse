/**
 * ExcalidrawBoard — P3-06
 * Live collaborative whiteboard using @excalidraw/excalidraw.
 * Avatar can drive this via IPC to simulate "writing on board".
 * Student can also draw freely.
 */
import { Excalidraw } from '@excalidraw/excalidraw'
import '@excalidraw/excalidraw/index.css'

interface ExcalidrawBoardProps {
  width?:  number | string
  height?: number | string
}

export function ExcalidrawBoard({ width = '100%', height = '100%' }: ExcalidrawBoardProps) {
  return (
    <div style={{ width, height, borderRadius: 8, overflow: 'hidden' }}>
      <Excalidraw
        theme="dark"
        initialData={{
          appState: {
            viewBackgroundColor: '#0A0A0F',
          } as never,
        }}
        UIOptions={{
          canvasActions: {
            loadScene:  true,
            export:     { saveFileToDisk: false },
            saveToActiveFile: false,
          },
        }}
      />
    </div>
  )
}
