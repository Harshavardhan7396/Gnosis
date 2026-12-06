import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Something went wrong while loading your data.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let friendlyMessage =
        'Something went wrong while syncing your learning data. Your local progress is safe.';
      try {
        const parsed = JSON.parse(this.state.errorMessage) as { error?: string };
        if (parsed.error && parsed.error.toLowerCase().includes('permission')) {
          friendlyMessage =
            'We could not access your cloud save right now. Please sign out and sign back in, or refresh the page.';
        }
      } catch {
        // Non-JSON error message
      }

      return (
        <div className="min-h-screen bg-surface text-on-surface flex items-center justify-center px-4 py-12">
          <div className="max-w-md w-full rounded-2xl bg-surface-container-lowest border border-outline-variant/50 p-6 sm:p-8 shadow-[0_8px_28px_-4px_rgba(28,25,23,0.08)] space-y-4">
            <div className="flex items-center gap-3 text-primary">
              <AlertCircle className="w-6 h-6 shrink-0" />
              <h1 className="text-lg font-semibold text-on-surface">
                Something interrupted GitStart
              </h1>
            </div>
            <p className="text-sm leading-relaxed text-on-surface-variant">{friendlyMessage}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-primary-container text-on-primary text-sm font-medium hover:bg-primary transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Reload GitStart</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
