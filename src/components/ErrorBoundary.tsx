import { Component, type ReactNode } from 'react'
import { reportError } from '../lib/cloud'

/** Never show a blank screen: if something crashes, offer a one-tap recovery. Data is safe in IndexedDB. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  componentDidCatch(error: Error) {
    reportError(error.message, error.stack, 'boundary')
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', padding: 24, zIndex: 999 }}>
        <div className="card center" style={{ maxWidth: 380 }}>
          <div style={{ fontSize: 48 }}>🛠️</div>
          <h3 style={{ margin: '8px 0' }}>Something went wrong</h3>
          <p className="muted" style={{ lineHeight: 1.5 }}>
            Your data is safe. Tap below to reload the app.
          </p>
          <pre className="muted" style={{ fontSize: 12, whiteSpace: 'pre-wrap', textAlign: 'left' }}>
            {this.state.error.message}
          </pre>
          <button className="btn primary block" onClick={() => location.reload()}>
            Reload
          </button>
        </div>
      </div>
    )
  }
}
