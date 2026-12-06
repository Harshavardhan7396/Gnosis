import { useState, useEffect, type FormEvent } from 'react';
import {
  EmailAuthProvider,
  deleteUser,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  ArrowLeft,
  CheckCircle2,
  Cloud,
  CloudOff,
  Download,
  LogOut,
  Trash2,
  X,
} from 'lucide-react';
import { googleProvider } from '../firebase';
import {
  deleteUserCloudDocument,
  mapFirebaseAuthError,
  type UserCloudDocument,
} from '../utils/cloudSync';
import type { StreakState } from '../utils/streak';

interface AccountPageProps {
  user: FirebaseUser;
  cloudSnapshot: UserCloudDocument;
  totalAvailableLessons: number;
  streakState: StreakState;
  isOnline: boolean;
  onSignOut: () => Promise<void>;
  onAccountDeleted: () => void;
  onBackToLessons: () => void;
}

export function AccountPage({
  user,
  cloudSnapshot,
  totalAvailableLessons,
  streakState,
  isOnline,
  onSignOut,
  onAccountDeleted,
  onBackToLessons,
}: AccountPageProps) {
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [needsReauth, setNeedsReauth] = useState(false);
  const [reauthPassword, setReauthPassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [downloadDone, setDownloadDone] = useState(false);

  const hasPasswordProvider = user.providerData.some((p) => p.providerId === 'password');
  const hasGoogleProvider = user.providerData.some((p) => p.providerId === 'google.com');

  useEffect(() => {
    if (!deleteModalOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) {
        setDeleteModalOpen(false);
        setNeedsReauth(false);
        setReauthPassword('');
        setDeleteError(null);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [deleteModalOpen, deleting]);

  const handleDownloadData = () => {
    const exportPayload = {
      exportedAt: new Date().toISOString(),
      account: {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        providers: user.providerData.map((p) => p.providerId),
      },
      data: cloudSnapshot,
    };

    const jsonString = JSON.stringify(exportPayload, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `gitstart-my-data-${dateStamp}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    setDownloadDone(true);
    window.setTimeout(() => setDownloadDone(false), 3000);
  };

  const executeDeletion = async () => {
    setDeleteError(null);
    setDeleting(true);
    try {
      // Check if session is older than 4 minutes to avoid deleting Firestore data before re-auth
      const lastSignInMs = user.metadata.lastSignInTime
        ? new Date(user.metadata.lastSignInTime).getTime()
        : 0;
      const isRecentSignIn = lastSignInMs > 0 && Date.now() - lastSignInMs < 4 * 60 * 1000;

      if (!isRecentSignIn && !needsReauth) {
        setNeedsReauth(true);
        setDeleting(false);
        return;
      }

      await deleteUserCloudDocument(user.uid);
      await deleteUser(user);
      setDeleteModalOpen(false);
      onAccountDeleted();
    } catch (error) {
      const code =
        error && typeof error === 'object' && 'code' in error
          ? String((error as { code?: unknown }).code)
          : '';
      if (code === 'auth/requires-recent-login') {
        setNeedsReauth(true);
        setDeleteError('For your safety, please confirm your sign-in before deleting your account.');
      } else {
        setDeleteError(mapFirebaseAuthError(error));
      }
    } finally {
      setDeleting(false);
    }
  };

  const handleReauthWithGoogle = async () => {
    setDeleteError(null);
    setDeleting(true);
    try {
      await reauthenticateWithPopup(user, googleProvider);
      await deleteUserCloudDocument(user.uid);
      await deleteUser(user);
      setDeleteModalOpen(false);
      onAccountDeleted();
    } catch (error) {
      setDeleteError(mapFirebaseAuthError(error));
    } finally {
      setDeleting(false);
    }
  };

  const handleReauthWithPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!user.email || !reauthPassword) {
      setDeleteError('Please enter your password to confirm.');
      return;
    }
    setDeleteError(null);
    setDeleting(true);
    try {
      const credential = EmailAuthProvider.credential(user.email, reauthPassword);
      await reauthenticateWithCredential(user, credential);
      setReauthPassword('');
      await deleteUserCloudDocument(user.uid);
      await deleteUser(user);
      setDeleteModalOpen(false);
      onAccountDeleted();
    } catch (error) {
      setDeleteError(mapFirebaseAuthError(error));
    } finally {
      setDeleting(false);
    }
  };

  const displayLabel = user.displayName?.trim() || user.email || 'GitStart Learner';

  return (
    <div className="w-full py-6 sm:py-10">
      <div className="max-w-2xl mx-auto space-y-6">
        <button
          type="button"
          onClick={onBackToLessons}
          className="inline-flex items-center gap-1.5 text-sm text-on-surface-variant hover:text-on-surface transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to lessons</span>
        </button>

        {/* Account Summary Card */}
        <section className="rounded-2xl bg-surface-container-lowest border border-outline-variant/50 shadow-[0_8px_24px_-4px_rgba(28,25,23,0.06)] p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-primary">
                Your Account
              </div>
              <h1 className="text-2xl sm:text-[28px] leading-tight font-medium text-on-surface break-words">
                {displayLabel}
              </h1>
              {user.email && (
                <p className="text-sm text-on-surface-variant break-all">{user.email}</p>
              )}
            </div>

            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border ${
                isOnline
                  ? 'bg-secondary-container/35 border-secondary/35 text-on-secondary-container'
                  : 'bg-surface-container-low border-outline-variant/50 text-on-surface-variant'
              }`}
            >
              {isOnline ? (
                <>
                  <Cloud className="w-3.5 h-3.5 text-secondary" />
                  <span>Cloud sync on</span>
                </>
              ) : (
                <>
                  <CloudOff className="w-3.5 h-3.5" />
                  <span>Offline (saves locally)</span>
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            <div className="rounded-xl bg-surface-container-low border border-outline-variant/35 p-4">
              <div className="text-[11px] uppercase tracking-[0.08em] text-on-surface-variant mb-1">
                Completed lessons
              </div>
              <div className="text-xl font-semibold text-on-surface tabular-nums">
                {cloudSnapshot.completedLessonIds.length}{' '}
                <span className="text-sm font-normal text-on-surface-variant">
                  / {totalAvailableLessons}
                </span>
              </div>
            </div>

            <div className="rounded-xl bg-surface-container-low border border-outline-variant/35 p-4">
              <div className="text-[11px] uppercase tracking-[0.08em] text-on-surface-variant mb-1">
                Skipped lessons
              </div>
              <div className="text-xl font-semibold text-on-surface tabular-nums">
                {cloudSnapshot.skippedLessonIds.length}
              </div>
            </div>

            <div className="rounded-xl bg-surface-container-low border border-outline-variant/35 p-4">
              <div className="text-[11px] uppercase tracking-[0.08em] text-on-surface-variant mb-1">
                Learning streak
              </div>
              <div className="text-xl font-semibold text-on-surface tabular-nums">
                {streakState.streakDays}{' '}
                <span className="text-sm font-normal text-on-surface-variant">
                  {streakState.streakDays === 1 ? 'day' : 'days'}
                </span>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-outline-variant/35 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleDownloadData}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-surface-container-low border border-outline-variant/55 text-sm font-medium text-on-surface hover:bg-surface-container transition-colors cursor-pointer"
            >
              {downloadDone ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-secondary" />
                  <span>Downloaded JSON</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  <span>Download my data</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={signingOut}
              onClick={async () => {
                setSigningOut(true);
                try {
                  await onSignOut();
                } finally {
                  setSigningOut(false);
                }
              }}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-surface-container-low border border-outline-variant/55 text-sm font-medium text-on-surface hover:bg-surface-container transition-colors disabled:opacity-60 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>{signingOut ? 'Signing out...' : 'Sign out'}</span>
            </button>
          </div>
        </section>

        {/* Danger Zone */}
        <section className="rounded-2xl bg-surface-container-lowest border border-error/30 p-6 sm:p-7 space-y-3">
          <h2 className="text-base font-medium text-on-surface">Delete your account</h2>
          <p className="text-sm text-on-surface-variant leading-relaxed">
            Permanently remove your GitStart account and all saved cloud data (lesson progress, quiz
            scores, streak, review schedule, feedback, and settings). You can download a copy of
            your data first.
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={() => {
                setDeleteError(null);
                setNeedsReauth(false);
                setReauthPassword('');
                setDeleteModalOpen(true);
              }}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-error/45 bg-error-container/35 text-sm font-medium text-on-error-container hover:bg-error-container/60 transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>Delete my account and data</span>
            </button>
          </div>
        </section>
      </div>

      {deleteModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-on-surface/40 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-modal-title"
          onClick={() => {
            if (!deleting) setDeleteModalOpen(false);
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-surface-container-lowest border border-outline-variant/60 shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <h2
                id="delete-account-modal-title"
                className="text-lg font-semibold text-on-surface"
              >
                Delete my account and data?
              </h2>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteModalOpen(false)}
                aria-label="Close confirmation dialog"
                className="p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-on-surface-variant leading-relaxed">
              This will permanently delete your account and erase your saved lesson progress, quiz
              scores, streak, review schedule, feedback, and settings from our servers. This cannot
              be undone.
            </p>

            {deleteError && (
              <div
                role="alert"
                className="rounded-xl border border-error/40 bg-error-container/45 px-3.5 py-2.5 text-xs text-on-error-container leading-relaxed"
              >
                {deleteError}
              </div>
            )}

            {needsReauth ? (
              <div className="space-y-3 pt-1 border-t border-outline-variant/35">
                <p className="text-xs font-medium text-on-surface">
                  Please confirm your identity to finish deleting your account:
                </p>

                {hasGoogleProvider && (
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleReauthWithGoogle}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-primary-container text-on-primary text-sm font-medium hover:bg-primary transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    <span>{deleting ? 'Deleting...' : 'Confirm with Google & delete'}</span>
                  </button>
                )}

                {hasPasswordProvider && (
                  <form onSubmit={handleReauthWithPassword} className="space-y-3">
                    <input
                      type="password"
                      autoComplete="current-password"
                      value={reauthPassword}
                      onChange={(e) => setReauthPassword(e.target.value)}
                      placeholder="Enter your current password"
                      className="w-full px-3 py-2.5 rounded-lg bg-surface-container-low border border-outline-variant/55 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                    <button
                      type="submit"
                      disabled={deleting}
                      className="w-full inline-flex items-center justify-center px-4 py-2.5 rounded-lg bg-primary-container text-on-primary text-sm font-medium hover:bg-primary transition-colors disabled:opacity-60 cursor-pointer"
                    >
                      {deleting ? 'Deleting...' : 'Confirm password & delete'}
                    </button>
                  </form>
                )}
              </div>
            ) : (
              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setDeleteModalOpen(false)}
                  className="px-4 py-2.5 rounded-lg border border-outline-variant/55 bg-surface-container-lowest text-sm font-medium text-on-surface hover:bg-surface-container-low transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={executeDeletion}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-error text-on-primary text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-60 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{deleting ? 'Deleting...' : 'Yes, delete everything'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
