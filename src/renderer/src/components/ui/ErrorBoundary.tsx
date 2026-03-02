/**
 * ErrorBoundary — catches render errors anywhere in the tree and shows a
 * fallback instead of a blank screen.
 */
import { Component, ReactNode } from 'react'
import { COLORS } from '../../../../shared/constants'

interface Props {
  children:  ReactNode
  fallback?: ReactNode
  /** compact mode — small pill, not full-page */
  inline?:   boolean
}

interface State { error: Error | null }

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: { componentStack: string }) {
    console.error('[ErrorBoundary] Caught render error:', error, info.componentStack)
  }

  reset = () => this.setState({ error: null })

  render() {
    if (!this.state.error) return this.props.children

    if (this.props.fallback) return this.props.fallback

    if (this.props.inline) {
      return (
        <div
          style={{
            padding: '6px 10px',
            borderRadius: 6,
            background: 'rgba(255,80,80,0.12)',
            border: '1px solid rgba(255,80,80,0.25)',
            color: '#ff8080',
            fontSize: 11,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          ⚠ Component failed —{' '}
          <span
            onClick={this.reset}
            style={{ cursor: 'pointer', textDecoration: 'underline' }}
          >
            retry
          </span>
        </div>
      )
    }

    return (
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
          padding: 32,
          color: COLORS.textSecondary,
        }}
      >
        <div style={{ fontSize: 36 }}>⚠</div>
        <p style={{ fontSize: 14, color: COLORS.textPrimary, textAlign: 'center', margin: 0 }}>
          Something went wrong rendering this section.
        </p>
        <p style={{ fontSize: 12, color: COLORS.textSecondary, maxWidth: 320, textAlign: 'center', margin: 0 }}>
          {this.state.error.message}
        </p>
        <button
          onClick={this.reset}
          style={{
            marginTop: 8,
            padding: '6px 18px',
            borderRadius: 6,
            background: 'rgba(108,99,255,0.15)',
            border: '1px solid rgba(108,99,255,0.4)',
            color: COLORS.primary,
            cursor: 'pointer',
            fontSize: 13,
          }}
        >
          Try again
        </button>
      </div>
    )
  }
}
