import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import { AppProvider } from './context/AppContext.jsx'
import { clearSession } from './api/client.js'
import './index.css'

class CrmErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }
  static getDerivedStateFromError(error) {
    return { error }
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, background: 'var(--bg)', color: 'var(--ink)' }}>
          <div style={{ maxWidth: 420, textAlign: 'center', background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 14, padding: 28 }}>
            <h2 style={{ margin: '0 0 8px', fontSize: 18 }}>Something went wrong</h2>
            <p style={{ margin: '0 0 18px', fontSize: 13, color: 'var(--muted)' }}>
              Your CRM session or page state hit an unexpected error. Sign in again to continue.
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                clearSession()
                window.location.hash = '#/login'
                window.location.reload()
              }}
            >
              Back to Sign In
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <CrmErrorBoundary>
    <AppProvider>
      <App />
    </AppProvider>
  </CrmErrorBoundary>
)
