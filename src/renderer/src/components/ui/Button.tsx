import { ButtonHTMLAttributes, forwardRef, ReactNode } from 'react'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
type Size    = 'sm' | 'md' | 'lg'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  loading?: boolean
  icon?: ReactNode
  children?: ReactNode
}

const VARIANTS: Record<Variant, React.CSSProperties> = {
  primary:   { background: '#6C63FF', color: '#fff', border: '1px solid #6C63FF' },
  secondary: { background: 'transparent', color: '#6C63FF', border: '1px solid #6C63FF' },
  ghost:     { background: 'transparent', color: '#F0F0FF', border: '1px solid #2A2A40' },
  danger:    { background: '#FF4F6A', color: '#fff', border: '1px solid #FF4F6A' },
}

const SIZES: Record<Size, React.CSSProperties> = {
  sm: { padding: '6px 12px', fontSize: 12, borderRadius: 6 },
  md: { padding: '8px 16px', fontSize: 14, borderRadius: 8 },
  lg: { padding: '12px 24px', fontSize: 16, borderRadius: 10 },
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'primary', size = 'md', loading, icon, children, style, disabled, ...props }, ref) => {
    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        style={{
          ...VARIANTS[variant],
          ...SIZES[size],
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          fontWeight: 500,
          cursor: disabled || loading ? 'not-allowed' : 'pointer',
          opacity: disabled || loading ? 0.5 : 1,
          transition: 'all 0.15s ease',
          outline: 'none',
          ...style,
        }}
        {...props}
      >
        {loading ? (
          <span
            style={{
              width: 14,
              height: 14,
              border: '2px solid currentColor',
              borderTopColor: 'transparent',
              borderRadius: '50%',
              display: 'inline-block',
              animation: 'spin 0.8s linear infinite',
            }}
          />
        ) : (
          icon
        )}
        {children}
      </button>
    )
  }
)
Button.displayName = 'Button'
