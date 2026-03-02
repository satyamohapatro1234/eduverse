type BadgeVariant = 'primary' | 'success' | 'warning' | 'error' | 'muted'

interface BadgeProps {
  children: React.ReactNode
  variant?: BadgeVariant
  style?: React.CSSProperties
  className?: string
}

const COLORS: Record<BadgeVariant, { bg: string; color: string }> = {
  primary: { bg: 'rgba(108,99,255,0.15)', color: '#6C63FF' },
  success: { bg: 'rgba(34,211,160,0.15)',  color: '#22D3A0' },
  warning: { bg: 'rgba(255,170,0,0.15)',   color: '#FFAA00' },
  error:   { bg: 'rgba(255,79,106,0.15)',  color: '#FF4F6A' },
  muted:   { bg: 'rgba(128,128,168,0.15)', color: '#8080A8' },
}

export function Badge({ children, variant = 'primary', style: extraStyle, className }: BadgeProps) {
  const { bg, color } = COLORS[variant]
  return (
    <span
      className={className}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '2px 8px',
        borderRadius: 999,
        fontSize: 11,
        fontWeight: 600,
        letterSpacing: '0.04em',
        background: bg,
        color,
        ...extraStyle,
      }}
    >
      {children}
    </span>
  )
}
