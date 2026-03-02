interface ProgressBarProps {
  value: number          // 0–100
  color?: string
  height?: number
  label?: string
  showPercent?: boolean
}

export function ProgressBar({
  value,
  color = '#6C63FF',
  height = 6,
  label,
  showPercent,
}: ProgressBarProps) {
  const pct = Math.max(0, Math.min(100, value))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {(label || showPercent) && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          {label && <span style={{ fontSize: 12, color: '#8080A8' }}>{label}</span>}
          {showPercent && <span style={{ fontSize: 11, color: '#8080A8' }}>{pct}%</span>}
        </div>
      )}
      <div
        style={{
          width: '100%',
          height,
          background: '#2A2A40',
          borderRadius: height,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${pct}%`,
            height: '100%',
            background: color,
            borderRadius: height,
            transition: 'width 0.6s ease',
          }}
        />
      </div>
    </div>
  )
}
