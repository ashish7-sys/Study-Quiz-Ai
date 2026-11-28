import React, { useState } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  ArrowRight,
  CheckCircle2,
  Cloud,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  FIREBASE_AUTH_PROVIDERS_URL,
  formatFirebaseAuthError,
  isNativeCapacitorApp,
  reloadCurrentUser,
  resendVerificationEmail,
  sendPasswordReset,
  signInWithEmailPassword,
  signInWithGooglePopup,
  signOutFirebase,
  signUpWithEmailPassword,
} from '../firebase';
import { StudyQuizLogoMark } from './MascotAndIcons';

interface AuthWelcomeScreenProps {
  unverifiedUser?: FirebaseUser | null;
  onAuthenticated: (user: FirebaseUser) => void;
  onSkipForNow: () => void;
  onContinueUnverified?: () => void;
}

export function AuthWelcomeScreen({
  unverifiedUser = null,
  onAuthenticated,
  onSkipForNow,
  onContinueUnverified,
}: AuthWelcomeScreenProps) {
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busyGoogle, setBusyGoogle] = useState(false);
  const [busyEmail, setBusyEmail] = useState(false);
  const [busyVerify, setBusyVerify] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showConsoleLink, setShowConsoleLink] = useState(false);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const isNativeAndroid = isNativeCapacitorApp();

  const handleGoogle = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setShowConsoleLink(false);
    setBusyGoogle(true);
    try {
      const user = await signInWithGooglePopup();
      onAuthenticated(user);
    } catch (err) {
      const formatted = formatFirebaseAuthError(err);
      setErrorMsg(formatted.message);
      setShowConsoleLink(Boolean(formatted.needsConsoleEnable));
    } finally {
      setBusyGoogle(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMsg('Please enter a valid email address (e.g., student@gmail.com).');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }

    setErrorMsg(null);
    setInfoMsg(null);
    setShowConsoleLink(false);
    setBusyEmail(true);
    try {
      const user =
        authMode === 'signup'
          ? await signUpWithEmailPassword(trimmedEmail, password)
          : await signInWithEmailPassword(trimmedEmail, password);
      onAuthenticated(user);
    } catch (err) {
      const formatted = formatFirebaseAuthError(err);
      setErrorMsg(formatted.message);
      setShowConsoleLink(Boolean(formatted.needsConsoleEnable));
    } finally {
      setBusyEmail(false);
    }
  };

  const handleForgotPassword = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMsg('Enter your email address above first, then tap Forgot Password.');
      return;
    }
    setErrorMsg(null);
    setInfoMsg(null);
    setBusyEmail(true);
    try {
      await sendPasswordReset(trimmedEmail);
      setInfoMsg(`Password reset link sent to ${trimmedEmail}. Check your inbox or spam folder.`);
    } catch (err) {
      const formatted = formatFirebaseAuthError(err);
      setErrorMsg(formatted.message);
      setShowConsoleLink(Boolean(formatted.needsConsoleEnable));
    } finally {
      setBusyEmail(false);
    }
  };

  const handleCheckVerified = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setBusyVerify(true);
    try {
      const refreshed = await reloadCurrentUser();
      if (refreshed?.emailVerified) {
        onAuthenticated(refreshed);
      } else {
        setErrorMsg('Your email is not verified yet. Open the verification link in your inbox and tap again.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not check verification status.');
    } finally {
      setBusyVerify(false);
    }
  };

  const handleResendVerification = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setBusyVerify(true);
    try {
      await resendVerificationEmail();
      setInfoMsg(`Verification email re-sent to ${unverifiedUser?.email}.`);
    } catch (err) {
      const formatted = formatFirebaseAuthError(err);
      setErrorMsg(formatted.message);
    } finally {
      setBusyVerify(false);
    }
  };

  return (
    <div className="cosmic-canvas flex min-h-screen w-screen flex-col items-center justify-center overflow-y-auto px-4 py-8 text-slate-900 dark:text-slate-100">
      <div className="w-full max-w-md">
        {/* Brand Header */}
        <div className="mb-6 flex flex-col items-center text-center">
          <StudyQuizLogoMark className="h-14 w-14 shadow-[0_0_28px_rgba(168,85,247,0.55)]" />
          <h1 className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            StudyQuiz{' '}
            <span className="bg-gradient-to-r from-fuchsia-400 to-cyan-400 bg-clip-text text-transparent">
              AI
            </span>
          </h1>
          <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-slate-600 dark:text-indigo-200/80 sm:text-sm">
            Sign in once to save all your AI quizzes, scores, Weak Bank mastery, and Others&apos; Quizzes safely in the cloud.
          </p>
        </div>

        {/* Main Auth Card */}
        <div className="glass-card rounded-3xl border border-purple-500/30 p-5 shadow-2xl sm:p-6">
          {unverifiedUser ? (
            /* Email Verification Step for Newly Created Email/Password Accounts */
            <div className="space-y-4 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-cyan-500/15 text-cyan-500 dark:text-cyan-300">
                <Mail className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Verify Your Email
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-indigo-200/80">
                  We sent a quick verification link to{' '}
                  <strong className="text-slate-900 dark:text-white">{unverifiedUser.email}</strong>.
                  Click the link to activate cloud quiz sync.
                </p>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-left text-xs font-medium text-rose-600 dark:text-rose-300"
                >
                  {errorMsg}
                </div>
              )}

              {infoMsg && (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-left text-xs font-medium text-emerald-700 dark:text-emerald-300"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{infoMsg}</span>
                </div>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={busyVerify}
                  onClick={() => void handleCheckVerified()}
                  className="start-studying-card flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold text-white disabled:opacity-60"
                >
                  {busyVerify ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <RefreshCw className="h-4 w-4" />
                  )}
                  <span>I&apos;ve Verified — Continue</span>
                </button>

                <button
                  type="button"
                  disabled={busyVerify}
                  onClick={() => void handleResendVerification()}
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-purple-500/30 dark:bg-[#120d2e] dark:text-indigo-100 dark:hover:bg-purple-900/40"
                >
                  Resend Verification Email
                </button>

                <div className="flex items-center justify-between pt-1 text-xs">
                  {onContinueUnverified && (
                    <button
                      type="button"
                      onClick={onContinueUnverified}
                      className="font-medium text-cyan-600 hover:underline dark:text-cyan-300"
                    >
                      Continue locally for now
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void signOutFirebase()}
                    className="font-medium text-slate-500 hover:text-rose-500 dark:text-indigo-300/75"
                  >
                    Use another account
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* Standard Dual-Method Sign-In / Sign-Up Screen */
            <div className="space-y-4">
              {/* Method 1: Continue with Google (Shown on top on Web; on Android APK Email/Password is primary to avoid WebView OAuth block) */}
              {!isNativeAndroid && (
                <>
                  <button
                    type="button"
                    disabled={busyGoogle || busyEmail}
                    onClick={() => void handleGoogle()}
                    className="flex w-full items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-900 shadow-sm transition-all hover:border-purple-400 hover:bg-slate-50 active:scale-[0.99] disabled:opacity-60 dark:border-white/15 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100"
                  >
                    {busyGoogle ? (
                      <Loader2 className="h-5 w-5 animate-spin text-purple-600" />
                    ) : (
                      <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.28 14.29A7.18 7.18 0 0 1 4.9 12c0-.79.14-1.56.38-2.29V6.61H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 4.76c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1c.95-2.84 3.6-4.95 6.72-4.95z"
                        />
                      </svg>
                    )}
                    <span>{busyGoogle ? 'Connecting Google...' : 'Continue with Google'}</span>
                  </button>

                  {/* Divider */}
                  <div className="relative flex items-center py-1">
                    <div className="flex-1 border-t border-slate-200 dark:border-purple-500/25" />
                    <span className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-indigo-300/65">
                      or with Email &amp; Password
                    </span>
                    <div className="flex-1 border-t border-slate-200 dark:border-purple-500/25" />
                  </div>
                </>
              )}

              {/* Method 2: Email & Password Mode Switcher */}
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-[#0b0822]">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('signin');
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className={`rounded-lg py-2 text-xs font-bold transition-all ${
                    authMode === 'signin'
                      ? 'bg-purple-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 dark:text-indigo-200/75 dark:hover:text-white'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('signup');
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className={`rounded-lg py-2 text-xs font-bold transition-all ${
                    authMode === 'signup'
                      ? 'bg-purple-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 dark:text-indigo-200/75 dark:hover:text-white'
                  }`}
                >
                  Create Account
                </button>
              </div>

              <form onSubmit={(e) => void handleEmailSubmit(e)} className="space-y-3">
                <div>
                  <label
                    htmlFor="auth-email"
                    className="mb-1 block text-xs font-semibold text-slate-700 dark:text-indigo-200"
                  >
                    Email / Gmail Address
                  </label>
                  <div className="relative">
                    <Mail
                      className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@gmail.com"
                      className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-purple-500 focus:outline-none dark:border-purple-500/35 dark:bg-[#0b0822] dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label
                      htmlFor="auth-password"
                      className="text-xs font-semibold text-slate-700 dark:text-indigo-200"
                    >
                      Password
                    </label>
                    {authMode === 'signin' && (
                      <button
                        type="button"
                        onClick={() => void handleForgotPassword()}
                        className="text-[11px] font-semibold text-purple-600 hover:underline dark:text-cyan-300"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={authMode === 'signup' ? 'At least 6 characters' : 'Enter password'}
                      className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-10 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-purple-500 focus:outline-none dark:border-purple-500/35 dark:bg-[#0b0822] dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute top-1/2 right-3 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs leading-relaxed font-medium text-rose-600 dark:text-rose-300"
                  >
                    <p>{errorMsg}</p>
                    {showConsoleLink && (
                      <a
                        href={FIREBASE_AUTH_PROVIDERS_URL}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1.5 inline-flex items-center gap-1 font-bold text-cyan-600 underline dark:text-cyan-300"
                      >
                        <span>Open Firebase Authentication Providers</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                )}

                {infoMsg && (
                  <div
                    role="status"
                    className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{infoMsg}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busyEmail || busyGoogle}
                  className="start-studying-card flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold text-white shadow-[0_8px_22px_rgba(124,58,237,0.4)] transition-transform active:scale-[0.99] disabled:opacity-60"
                >
                  {busyEmail ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>
                    {busyEmail
                      ? authMode === 'signup'
                        ? 'Creating Account...'
                        : 'Signing In...'
                      : authMode === 'signup'
                      ? 'Create Account with Email'
                      : 'Sign In with Email'}
                  </span>
                  {!busyEmail && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                </button>
              </form>

              {/* Cloud Benefits Strip */}
              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 pt-1 text-[11px] text-slate-500 dark:text-indigo-200/70">
                <span className="inline-flex items-center gap-1">
                  <Cloud className="h-3.5 w-3.5 text-cyan-500" aria-hidden="true" />
                  <span>Auto Cloud Backup</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                  <span>Sign in once only</span>
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Skip for Now Option — Returns next time the app opens */}
        {!unverifiedUser && (
          <div className="mt-4 text-center">
            <button
              type="button"
              onClick={onSkipForNow}
              className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-500 transition-colors hover:bg-slate-200/60 hover:text-slate-900 dark:text-indigo-200/75 dark:hover:bg-purple-900/40 dark:hover:text-white"
            >
              Skip for now →
            </button>
            <p className="mt-1 text-[11px] text-slate-400 dark:text-indigo-300/55">
              You won&apos;t be interrupted inside the app. This screen will appear again next time you open StudyQuiz AI.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
