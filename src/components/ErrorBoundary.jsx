import React from 'react'
import { t } from '../i18n'

// The crash may be in the translation lookup or the store, so the screen needs neither.
const FALLBACK = {
  en: { title: 'Something went wrong', unknown: 'Unknown error', retry: 'Retry', reload: 'Reload page' },
  'zh-TW': { title: '發生錯誤', unknown: '未知錯誤', retry: '重試', reload: '重新載入頁面' },
}
const BUTTON_STYLE = {
  padding: '6px 16px', borderRadius: '4px', border: '1px solid #555',
  background: '#333', color: '#ccc', cursor: 'pointer', fontSize: '12px',
}

function text(key) {
  const lang = typeof document !== 'undefined' ? document.documentElement.lang : 'en'
  const fallback = (FALLBACK[lang] || FALLBACK.en)[key]
  try {
    return t(`errors.${key}`, fallback)
  } catch (err) {
    console.warn('[ErrorBoundary] translation failed:', err?.name)
    return fallback
  }
}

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
        <div role="alert" style={{
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          width: '100%', height: '100%', background: '#1a1814', color: '#ccc',
          fontFamily: 'monospace', flexDirection: 'column', gap: '12px',
        }}>
          <div style={{ fontSize: '16px', color: '#E24B4A' }}>{text('title')}</div>
          <div style={{ fontSize: '11px', color: '#888', maxWidth: '400px', textAlign: 'center' }}>
            {this.state.error?.message || text('unknown')}
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" onClick={this.reset} style={BUTTON_STYLE}>
              {text('retry')}
            </button>
            <button type="button" onClick={() => window.location.reload()} style={BUTTON_STYLE}>
              {text('reload')}
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
