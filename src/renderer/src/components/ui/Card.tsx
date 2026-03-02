import { HTMLAttributes, ReactNode } from 'react'

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode
  glow?: 'primary' | 'cyan' | 'none'
  padding?: number | string
}

export function Card({ children, glow = 'none', padding = 16, style, className = '', ...props }: CardProps) {
  const glowStyle =
    glow === 'primary' ? { boxShadow: '0 0 20px rgba(108,99,255,0.2)' }
    : glow === 'cyan'  ? { boxShadow: '0 0 20px rgba(0,217,255,0.2)' }
    : {}

  return (
    <div
      className={`glass ${className}`}
      style={{
        borderRadius: 12,
        padding,
        ...glowStyle,
        ...style,
      }}
      {...props}
    >
      {children}
    </div>
  )
}
