import { useState, type FormEvent } from 'react';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Lock, Mail, ShieldCheck, User } from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import { mapFirebaseAuthError } from '../utils/cloudSync';

interface AuthPageProps {
  initialMode?: 'signin' | 'signup';
  onSuccess: () => void;
  onBackToLessons: () => void;
}

export function AuthPage({
  initialMode = 'signin',
  onSuccess,
  onBackToLessons,
}: AuthPageProps) {
  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot'>(initialMode);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [resetSentMessage, setResetSentMessage] = useState<string | null>(null);

  const switchMode = (nextMode: 'signin' | 'signup' | 'forgot') => {
    setMode(nextMode);
    setErrorMessage(null);
    setResetSentMessage(null);
    setPassword('');
  };

  const handleGoogleSignIn = async () => {
    setErrorMessage(null);
    setResetSentMessage(null);
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
      setPassword('');
      onSuccess();
    } catch (error) {
      setErrorMessage(mapFirebaseAuthError(error));
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setResetSentMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrorMessage('Please enter your email address.');
      return;
    }

    if (mode === 'forgot') {
      setLoading(true);
      try {
        await sendPasswordResetEmail(auth, trimmedEmail);
        setResetSentMessage(
          `We sent a password reset link to ${trimmedEmail}. Check your inbox (and spam folder), then come back to sign in.`
        );
      } catch (error) {
        setErrorMessage(mapFirebaseAuthError(error));
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!password) {
      setErrorMessage('Please enter your password.');
      return;
    }

    if (mode === 'signup' && password.length < 6) {
      setErrorMessage('Please choose a password with at least 6 characters.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'signin') {
        await signInWithEmailAndPassword(auth, trimmedEmail, password);
      } else {
        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        const trimmedName = displayName.trim();
        if (trimmedName) {
          await updateProfile(cred.user, { displayName: trimmedName });
        }
      }
      setPassword('');
      onSuccess();
    } catch (error) {
      setErrorMessage(mapFirebaseAuthError(error));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full py-6 sm:py-10">
      <div className="max-w-md mx-auto">
        <button
          type="button"
          onClick={onBackToLessons}
          className="inline-flex items-center gap-1.5 text-sm text-on-surface-variant hover:text-on-surface transition-colors mb-6 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to lessons (stay as guest)</span>
        </button>

        <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/50 shadow-[0_12px_32px_-4px_rgba(28,25,23,0.08)] p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-primary">
              GitStart Account
            </div>
            <h1 className="text-2xl sm:text-[28px] leading-tight font-medium text-on-surface">
              {mode === 'signin'
                ? 'Sign in to your account'
                : mode === 'signup'
                  ? 'Create a free account'
                  : 'Reset your password'}
            </h1>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              {mode === 'forgot'
                ? 'Enter your email and we will send you a link to choose a new password.'
                : 'Save your lesson progress, quiz scores, and streak across every device.'}
            </p>
          </div>

          {mode !== 'forgot' && (
            <div
              role="tablist"
              aria-label="Sign in or create account"
              className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-surface-container-low border border-outline-variant/40"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signin'}
                onClick={() => switchMode('signin')}
                className={`py-2 px-3 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  mode === 'signin'
                    ? 'bg-surface-container-lowest text-primary border border-primary/30 shadow-xs'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signup'}
                onClick={() => switchMode('signup')}
                className={`py-2 px-3 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  mode === 'signup'
                    ? 'bg-surface-container-lowest text-primary border border-primary/30 shadow-xs'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                Sign up
              </button>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="rounded-xl border border-error/40 bg-error-container/50 px-4 py-3 text-sm text-on-error-container leading-relaxed"
            >
              {errorMessage}
            </div>
          )}

          {resetSentMessage && (
            <div
              role="status"
              className="rounded-xl border border-secondary/40 bg-secondary-container/40 px-4 py-3 text-sm text-on-secondary-container leading-relaxed flex items-start gap-2.5"
            >
              <CheckCircle2 className="w-4 h-4 text-secondary shrink-0 mt-0.5" />
              <span>{resetSentMessage}</span>
            </div>
          )}

          {mode !== 'forgot' && (
            <>
              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleSignIn}
                className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-3 rounded-lg bg-surface-container-lowest border border-outline-variant/65 text-on-surface text-sm font-medium hover:bg-surface-container-low transition-colors disabled:opacity-60 cursor-pointer"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>Continue with Google</span>
              </button>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-outline-variant/40" />
                <span className="px-3 text-xs text-on-surface-variant">or use email</span>
                <div className="flex-grow border-t border-outline-variant/40" />
              </div>
            </>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {mode === 'signup' && (
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-display-name"
                  className="block text-xs font-medium text-on-surface"
                >
                  Your name <span className="text-on-surface-variant font-normal">(optional)</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-display-name"
                    type="text"
                    autoComplete="name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Alex"
                    className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-surface-container-low border border-outline-variant/55 text-sm text-on-surface placeholder:text-on-surface-variant/60 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="block text-xs font-medium text-on-surface">
                Email address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-surface-container-low border border-outline-variant/55 text-sm text-on-surface placeholder:text-on-surface-variant/60 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary"
                />
              </div>
            </div>

            {mode !== 'forgot' && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium text-on-surface"
                  >
                    Password
                  </label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-xs font-medium text-primary hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? 'At least 6 characters' : 'Your password'}
                    className="w-full pl-9 pr-10 py-2.5 rounded-lg bg-surface-container-low border border-outline-variant/55 text-sm text-on-surface placeholder:text-on-surface-variant/60 focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-on-surface-variant hover:text-on-surface cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center px-5 py-3 rounded-lg bg-primary-container text-on-primary text-sm font-medium hover:bg-primary transition-colors disabled:opacity-60 cursor-pointer"
            >
              {loading
                ? 'Please wait...'
                : mode === 'signin'
                  ? 'Sign in'
                  : mode === 'signup'
                    ? 'Create account'
                    : 'Send password reset email'}
            </button>

            {mode === 'forgot' && (
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className="w-full text-center text-xs font-medium text-on-surface-variant hover:text-on-surface py-1 cursor-pointer"
              >
                Back to Sign in
              </button>
            )}
          </form>

          {mode === 'signup' && (
            <div className="rounded-xl bg-surface-container-low/90 border border-outline-variant/40 p-3.5 flex items-start gap-2.5 text-xs text-on-surface-variant leading-relaxed">
              <ShieldCheck className="w-4 h-4 text-secondary shrink-0 mt-0.5" />
              <p>
                <span className="font-medium text-on-surface">Privacy note:</span> We only store
                your lesson progress, quiz scores, streak, review schedule, feedback, and display
                settings so they follow you across devices. Your data is never sold or shared.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
