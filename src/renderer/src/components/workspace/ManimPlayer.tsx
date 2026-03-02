/**
 * ManimPlayer — Phase 4
 * Video player for Manim-rendered math animations (.mp4 files).
 * Director provides the path to a rendered video file.
 * Falls back to a placeholder if file is not yet rendered.
 */

interface ManimPlayerProps {
  videoPath?:  string   // absolute path to .mp4 file
  videoB64?:   string   // base64 encoded video (for IPC delivery)
  width?:      number | string
  height?:     number | string
  autoPlay?:   boolean
}

export function ManimPlayer({
  videoPath,
  videoB64,
  width = '100%',
  height = '100%',
  autoPlay = true,
}: ManimPlayerProps) {
  const src = videoB64
    ? `data:video/mp4;base64,${videoB64}`
    : videoPath
      ? `file://${videoPath}`
      : null

  if (!src) {
    return (
      <div style={{
        width, height,
        display:        'flex',
        flexDirection:  'column',
        alignItems:     'center',
        justifyContent: 'center',
        background:     '#0A0A0F',
        borderRadius:   8,
        color:          '#404060',
        fontSize:       13,
        gap:            8,
      }}>
        <span style={{ fontSize: 32 }}>🎬</span>
        Animation will appear here
        <span style={{ fontSize: 11, color: '#2A2A40' }}>
          Manim renders on demand when OpenClaw generates it
        </span>
      </div>
    )
  }

  return (
    <video
      src={src}
      autoPlay={autoPlay}
      controls
      loop
      muted={false}
      style={{
        width,
        height,
        borderRadius: 8,
        background:   '#0A0A0F',
        objectFit:    'contain',
      }}
    />
  )
}
