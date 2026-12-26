import { Component } from 'react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: '100vh',
            padding: '2rem',
            fontFamily: 'Outfit, sans-serif',
            color: '#e2e8f0',
            background: '#0a0e17',
          }}
        >
          <div
            style={{
              textAlign: 'center',
              maxWidth: 480,
              padding: '3rem',
              background: 'rgba(17, 24, 39, 0.65)',
              border: '1px solid rgba(148, 163, 184, 0.12)',
              borderRadius: 24,
              backdropFilter: 'blur(16px)',
            }}
          >
            <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>⚠️</div>
            <h1 style={{ fontSize: '1.5rem', marginBottom: '0.5rem' }}>
              Something went wrong
            </h1>
            <p
              style={{
                color: '#94a3b8',
                fontSize: '0.9rem',
                marginBottom: '1.5rem',
              }}
            >
              An unexpected error occurred. Please refresh the page or contact
              support if the issue persists.
            </p>
            <button
              onClick={() => window.location.reload()}
              style={{
                padding: '0.75rem 2rem',
                background: 'linear-gradient(135deg, #00f0ff, #3b82f6)',
                border: 'none',
                borderRadius: 10,
                color: '#0a0e17',
                fontWeight: 700,
                fontSize: '0.9rem',
                cursor: 'pointer',
                fontFamily: 'Outfit, sans-serif',
              }}
            >
              🔄 Refresh Page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
