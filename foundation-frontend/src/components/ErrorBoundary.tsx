import { Component, type ReactNode, type ErrorInfo } from 'react';
import logger from '../utils/logger';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export default class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    logger.error('ErrorBoundary', 'ErrorBoundary caught:', error, errorInfo);
    // Dynamic import keeps @sentry/react out of the entry bundle; by the time a
    // render error occurs the chunk is usually cached from the idle-time init.
    import('../utils/sentry')
      .then(({ captureError }) => captureError(error, { componentStack: errorInfo.componentStack ?? '' }))
      .catch(() => { /* reporting is best-effort */ });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          padding: '2rem',
          margin: '2rem auto',
          maxWidth: '600px',
          border: '2px solid #ef4444',
          borderRadius: '8px',
          backgroundColor: '#fef2f2'
        }}>
          <h2 style={{ color: '#dc2626', marginBottom: '1rem' }}>⚠️ Something went wrong</h2>
          <p style={{ marginBottom: '1rem' }}>
            The page content failed to load. Please refresh the page or contact support.
          </p>
          <p style={{ marginBottom: '0' }}>
            <button
              onClick={() => window.location.reload()}
              style={{
                padding: '0.5rem 1.25rem',
                borderRadius: '6px',
                border: '1px solid #dc2626',
                background: '#fff',
                color: '#dc2626',
                cursor: 'pointer',
                fontWeight: 600,
              }}
            >
              Reload page
            </button>
          </p>
          {/* Stack traces reveal internals — dev builds only. Production
              failures are captured by Sentry (componentDidCatch). */}
          {import.meta.env.DEV && (
            <details style={{ marginTop: '1rem' }}>
              <summary style={{ cursor: 'pointer', fontWeight: 'bold' }}>Error Details</summary>
              <pre style={{
                marginTop: '0.5rem',
                padding: '1rem',
                backgroundColor: '#fff',
                border: '1px solid #ddd',
                borderRadius: '4px',
                overflow: 'auto',
                fontSize: '0.875rem'
              }}>
                {this.state.error?.toString()}
                {'\n'}
                {this.state.error?.stack}
              </pre>
            </details>
          )}
        </div>
      );
    }

    return this.props.children;
  }
}
