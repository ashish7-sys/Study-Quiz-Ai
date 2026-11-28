import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { FIREBASE_CONSOLE_UPGRADE_URL } from '../firebase';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  isQuotaError: boolean;
  isDailyReadQuota: boolean;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      isQuotaError: false,
      isDailyReadQuota: false,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const raw = error?.message || 'An unexpected error occurred.';
    let friendly = raw;
    try {
      const parsed = JSON.parse(raw) as { error?: string; operationType?: string; path?: string };
      if (parsed && typeof parsed.error === 'string') {
        friendly = `Cloud sync error (${parsed.operationType ?? 'operation'}): ${parsed.error}`;
      }
    } catch {
      // plain string error
    }
    const isQuotaError = /quota exceeded/i.test(raw);
    const isDailyReadQuota = raw.includes('Free daily read units per project');
    return {
      hasError: true,
      errorMessage: friendly,
      isQuotaError,
      isDailyReadQuota,
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('StudyQuiz AI ErrorBoundary caught:', error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#060414] px-5 py-10 text-slate-100">
        <div className="w-full max-w-md rounded-3xl border border-rose-500/35 bg-[#120d2c] p-6 text-center shadow-2xl">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-400">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-display text-lg font-bold text-white">
            Something went wrong
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-indigo-200/80">
            {this.state.isQuotaError
              ? 'Firebase Firestore daily free-tier quota was reached. Quota resets tomorrow, or you can inspect usage in Firebase Console.'
              : this.state.errorMessage}
          </p>
          {this.state.isDailyReadQuota && (
            <a
              href={FIREBASE_CONSOLE_UPGRADE_URL}
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-block text-xs font-semibold text-cyan-300 underline"
            >
              Open Firestore Database Console
            </a>
          )}
          <div className="mt-5 flex justify-center">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 rounded-2xl bg-purple-600 px-5 py-2.5 text-xs font-bold text-white transition hover:bg-purple-500"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Reload StudyQuiz AI</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
