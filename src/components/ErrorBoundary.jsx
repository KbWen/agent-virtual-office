import React from 'react'
import { t } from '../i18n'

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, info) {
    console.error('[ErrorBoundary]', error, info.componentStack)
  }

  // A changed resetKey (another selection, a toggle) is a fresh attempt.
  componentDidUpdate(prevProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) this.reset()
  }

  reset = () => this.setState({ hasError: false, error: null })

  render() {
    if (this.state.hasError) {
      // Overlays pass their own fallback (null = render nothing) so the office stays up.
      const { fallback } = this.props
      if (fallback !== undefined) return typeof fallback === 'function' ? fallback({ retry: this.reset }) : fallback
      return (
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          width: '100%', height: '100%', background: '#1a1814', color: '#ccc',
          fontFamily: 'monospace', flexDirection: 'column', gap: '12px',
        }}>
          <div style={{ fontSize: '16px', color: '#E24B4A' }}>{t('errors.title', 'Something went wrong')}</div>
          <div style={{ fontSize: '11px', color: '#888', maxWidth: '400px', textAlign: 'center' }}>
            {this.state.error?.message || t('errors.unknown', 'Unknown error')}
          </div>
          <button
            onClick={this.reset}
            style={{
              padding: '6px 16px', borderRadius: '4px', border: '1px solid #555',
              background: '#333', color: '#ccc', cursor: 'pointer', fontSize: '12px',
            }}
          >
            {t('errors.retry', 'Retry')}
          </button>
        </div>
      )
    }
    return this.props.children
  }
}
