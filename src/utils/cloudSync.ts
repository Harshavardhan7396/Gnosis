import { FirebaseError } from 'firebase/app';
import {
  deleteDoc,
  doc,
  getDoc,
  setDoc,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import type { Lesson } from '../types/lesson';
import { db, OperationType, handleFirestoreError } from '../firebase';
import {
  EMPTY_LESSON_PROGRESS,
  LAST_LESSON_STORAGE_KEY,
  LEGACY_PROGRESS_PREFIX,
  PROGRESS_V2_STORAGE_KEY,
  computeQuizStats,
  migrateLessonId,
  saveAllLessonProgress,
  saveLastLessonId,
  type SavedLessonProgress,
} from './progressStorage';
import {
  STREAK_STORAGE_KEY,
  getStoredStreakDates,
  normalizeStreakDates,
  saveStoredStreakDates,
} from './streak';
import {
  ONE_DAY_MS,
  SPACED_REVIEW_STORAGE_KEY,
  getSpacedReviewMap,
  saveSpacedReviewMap,
  type LessonReviewSchedule,
  type SpacedReviewMap,
} from './spacedReview';
import {
  FEEDBACK_STORAGE_KEY,
  getFeedbackStore,
  saveFeedbackStore,
  type FeedbackNote,
  type FeedbackStore,
  type SectionFeedbackRecord,
} from './feedback';
import {
  DEFAULT_SETTINGS,
  saveSettings,
  type AppSettings,
  type TextSize,
  type ThemePreference,
} from './settings';
import {
  saveLanguage,
  type SupportedLanguage,
} from './lessonTranslation';
import {
  safeLocalStorageGet,
  safeLocalStorageKeys,
  safeLocalStorageRemove,
  safeLocalStorageSet,
} from './safeStorage';

export const LAST_SYNCED_UID_KEY = 'gitstart-last-synced-uid-v1';

export interface QuizScoreEntry {
  quizScore: number;
  quizTotal: number;
}

export interface UserCloudDocument {
  uid: string;
  email: string | null;
  displayName: string | null;
  completedLessonIds: string[];
  skippedLessonIds: string[];
  lessonProgress: Record<string, SavedLessonProgress>;
  quizScores: Record<string, QuizScoreEntry>;
  lastLessonId: string | null;
  streakDates: string[];
  reviewSchedule: SpacedReviewMap;
  feedback: FeedbackStore;
  language: SupportedLanguage;
  theme: ThemePreference;
  textSize: TextSize;
  updatedAt: string;
}

export interface LocalUserDataInput {
  progressByLessonId: Record<string, SavedLessonProgress>;
  lastLessonId: string | null;
  streakDates: string[];
  reviewSchedule: SpacedReviewMap;
  feedback: FeedbackStore;
  language: SupportedLanguage;
  settings: AppSettings;
}

function cleanReviewEntry(entry: LessonReviewSchedule): LessonReviewSchedule {
  const cleaned: LessonReviewSchedule = {
    lessonId: entry.lessonId,
    completedAt: entry.completedAt,
    nextReviewAt: entry.nextReviewAt,
    intervalDays: entry.intervalDays,
    reviewCount: entry.reviewCount,
  };
  if (typeof entry.lastReviewedAt === 'number') {
    cleaned.lastReviewedAt = entry.lastReviewedAt;
  }
  return cleaned;
}

function cleanFeedbackRecord(entry: SectionFeedbackRecord): SectionFeedbackRecord {
  const cleaned: SectionFeedbackRecord = {
    lessonId: entry.lessonId,
    lessonTitle: entry.lessonTitle,
    sectionId: entry.sectionId,
    sectionTitle: entry.sectionTitle,
    thumbsUp: Math.max(0, entry.thumbsUp),
    thumbsDown: Math.max(0, entry.thumbsDown),
    notes: entry.notes.map((n) => ({
      id: n.id,
      text: n.text,
      createdAt: n.createdAt,
    })),
    updatedAt: entry.updatedAt,
  };
  if (entry.userVote === 'up' || entry.userVote === 'down') {
    cleaned.userVote = entry.userVote;
  }
  return cleaned;
}

function sanitizeLessonEntry(lesson: Lesson, raw: Partial<SavedLessonProgress>): SavedLessonProgress {
  const completedStepIds = Array.isArray(raw.completedStepIds)
    ? Array.from(new Set(raw.completedStepIds.filter((s): s is string => typeof s === 'string')))
    : [];
  const selectedAnswers: Record<string, string> = {};
  if (raw.selectedAnswers && typeof raw.selectedAnswers === 'object' && !Array.isArray(raw.selectedAnswers)) {
    for (const [k, v] of Object.entries(raw.selectedAnswers)) {
      if (typeof v === 'string') {
        selectedAnswers[k] = v;
      }
    }
  }
  const computed = computeQuizStats(lesson, selectedAnswers);
  const lessonCompleted = Boolean(raw.lessonCompleted);
  const skipped = !lessonCompleted && Boolean(raw.skipped);

  return {
    completedStepIds,
    selectedAnswers,
    quizScore: computed.quizTotal > 0 ? computed.quizScore : typeof raw.quizScore === 'number' ? raw.quizScore : 0,
    quizTotal: computed.quizTotal > 0 ? computed.quizTotal : typeof raw.quizTotal === 'number' ? raw.quizTotal : 0,
    lessonCompleted,
    skipped,
  };
}

function mergeTwoLessonEntries(
  lesson: Lesson,
  primary: SavedLessonProgress,
  secondary: SavedLessonProgress
): SavedLessonProgress {
  const completedStepIds = Array.from(
    new Set([...primary.completedStepIds, ...secondary.completedStepIds])
  );

  const mergedAnswers: Record<string, string> = {
    ...secondary.selectedAnswers,
    ...primary.selectedAnswers,
  };

  // Never overwrite a correct answer with a wrong answer during merge
  const questionList =
    lesson.quizzes && lesson.quizzes.length > 0
      ? lesson.quizzes
      : lesson.quiz
        ? [lesson.quiz]
        : [];
  for (let i = 0; i < questionList.length; i++) {
    const q = questionList[i];
    const qKey = q.id ?? `q-${i}`;
    const pAns = primary.selectedAnswers[qKey];
    const sAns = secondary.selectedAnswers[qKey];
    if (pAns && sAns && pAns !== sAns) {
      const pCorrect = q.options.some((o) => o.id === pAns && o.isCorrect);
      const sCorrect = q.options.some((o) => o.id === sAns && o.isCorrect);
      if (sCorrect && !pCorrect) {
        mergedAnswers[qKey] = sAns;
      }
    }
  }

  const stats = computeQuizStats(lesson, mergedAnswers);
  const lessonCompleted = Boolean(primary.lessonCompleted || secondary.lessonCompleted);
  const skipped = !lessonCompleted && Boolean(primary.skipped || secondary.skipped);

  return {
    completedStepIds,
    selectedAnswers: mergedAnswers,
    quizScore: stats.quizTotal > 0 ? stats.quizScore : Math.max(primary.quizScore, secondary.quizScore),
    quizTotal: stats.quizTotal > 0 ? stats.quizTotal : Math.max(primary.quizTotal, secondary.quizTotal),
    lessonCompleted,
    skipped,
  };
}

export function buildUserCloudDocument(
  lessons: Lesson[],
  user: Pick<User, 'uid' | 'email' | 'displayName'>,
  input: LocalUserDataInput,
  updatedAt = new Date().toISOString()
): UserCloudDocument {
  const playableLessons = lessons.filter((l) => !l.comingSoon);
  const playableById = new Map(playableLessons.map((l) => [l.id, l]));

  const cleanProgress: Record<string, SavedLessonProgress> = {};
  for (const [rawId, entry] of Object.entries(input.progressByLessonId)) {
    const targetId = migrateLessonId(rawId);
    const lesson = playableById.get(targetId);
    if (!lesson || !entry) continue;
    const normalized = sanitizeLessonEntry(lesson, entry);
    cleanProgress[targetId] = cleanProgress[targetId]
      ? mergeTwoLessonEntries(lesson, cleanProgress[targetId], normalized)
      : normalized;
  }

  const completedLessonIds: string[] = [];
  const skippedLessonIds: string[] = [];
  const quizScores: Record<string, QuizScoreEntry> = {};

  for (const lesson of playableLessons) {
    const entry = cleanProgress[lesson.id];
    if (!entry) continue;
    if (entry.lessonCompleted) {
      completedLessonIds.push(lesson.id);
    } else if (entry.skipped) {
      skippedLessonIds.push(lesson.id);
    }
    if (entry.quizTotal > 0 || Object.keys(entry.selectedAnswers).length > 0) {
      quizScores[lesson.id] = {
        quizScore: entry.quizScore,
        quizTotal: entry.quizTotal,
      };
    }
  }

  const migratedLast = input.lastLessonId ? migrateLessonId(input.lastLessonId) : null;
  const validLastLessonId = migratedLast && playableById.has(migratedLast) ? migratedLast : null;

  const cleanReview: SpacedReviewMap = {};
  for (const [rawId, entry] of Object.entries(input.reviewSchedule)) {
    const targetId = migrateLessonId(rawId);
    if (!playableById.has(targetId) || !entry || typeof entry.nextReviewAt !== 'number') continue;
    cleanReview[targetId] = cleanReviewEntry({
      ...entry,
      lessonId: targetId,
    });
  }

  const cleanFeedback: FeedbackStore = {};
  for (const [key, rec] of Object.entries(input.feedback)) {
    if (!rec || !rec.lessonId || !rec.sectionId) continue;
    cleanFeedback[key] = cleanFeedbackRecord(rec);
  }

  return {
    uid: user.uid,
    email: user.email ?? null,
    displayName: user.displayName ?? null,
    completedLessonIds,
    skippedLessonIds,
    lessonProgress: cleanProgress,
    quizScores,
    lastLessonId: validLastLessonId,
    streakDates: normalizeStreakDates(input.streakDates),
    reviewSchedule: cleanReview,
    feedback: cleanFeedback,
    language: input.language,
    theme: input.settings.theme,
    textSize: input.settings.textSize,
    updatedAt,
  };
}

export function normalizeRemoteCloudDocument(
  raw: Record<string, unknown>,
  lessons: Lesson[],
  user: Pick<User, 'uid' | 'email' | 'displayName'>
): UserCloudDocument {
  const playableLessons = lessons.filter((l) => !l.comingSoon);
  const playableById = new Map(playableLessons.map((l) => [l.id, l]));

  const progressMap: Record<string, SavedLessonProgress> = {};
  const rawProgress =
    raw.lessonProgress && typeof raw.lessonProgress === 'object' && !Array.isArray(raw.lessonProgress)
      ? (raw.lessonProgress as Record<string, Partial<SavedLessonProgress>>)
      : {};

  for (const [rawId, rawEntry] of Object.entries(rawProgress)) {
    const targetId = migrateLessonId(rawId);
    const lesson = playableById.get(targetId);
    if (!lesson || !rawEntry || typeof rawEntry !== 'object') continue;
    const normalized = sanitizeLessonEntry(lesson, rawEntry);
    progressMap[targetId] = progressMap[targetId]
      ? mergeTwoLessonEntries(lesson, progressMap[targetId], normalized)
      : normalized;
  }

  if (Array.isArray(raw.completedLessonIds)) {
    for (const rawId of raw.completedLessonIds) {
      if (typeof rawId !== 'string') continue;
      const targetId = migrateLessonId(rawId);
      const lesson = playableById.get(targetId);
      if (!lesson) continue;
      const existing = progressMap[targetId] ?? { ...EMPTY_LESSON_PROGRESS };
      progressMap[targetId] = {
        ...existing,
        lessonCompleted: true,
        skipped: false,
      };
    }
  }

  if (Array.isArray(raw.skippedLessonIds)) {
    for (const rawId of raw.skippedLessonIds) {
      if (typeof rawId !== 'string') continue;
      const targetId = migrateLessonId(rawId);
      const lesson = playableById.get(targetId);
      if (!lesson) continue;
      const existing = progressMap[targetId] ?? { ...EMPTY_LESSON_PROGRESS };
      if (!existing.lessonCompleted) {
        progressMap[targetId] = {
          ...existing,
          skipped: true,
        };
      }
    }
  }

  const rawReview =
    raw.reviewSchedule && typeof raw.reviewSchedule === 'object' && !Array.isArray(raw.reviewSchedule)
      ? (raw.reviewSchedule as Record<string, Partial<LessonReviewSchedule>>)
      : {};
  const reviewSchedule: SpacedReviewMap = {};
  for (const [rawId, entry] of Object.entries(rawReview)) {
    const targetId = migrateLessonId(rawId);
    if (!playableById.has(targetId) || !entry || typeof entry !== 'object') continue;
    if (typeof entry.nextReviewAt !== 'number') continue;
    reviewSchedule[targetId] = cleanReviewEntry({
      lessonId: targetId,
      completedAt: typeof entry.completedAt === 'number' ? entry.completedAt : Date.now(),
      nextReviewAt: entry.nextReviewAt,
      intervalDays: typeof entry.intervalDays === 'number' ? entry.intervalDays : 1,
      lastReviewedAt: typeof entry.lastReviewedAt === 'number' ? entry.lastReviewedAt : undefined,
      reviewCount: typeof entry.reviewCount === 'number' ? entry.reviewCount : 0,
    });
  }

  const rawFeedback =
    raw.feedback && typeof raw.feedback === 'object' && !Array.isArray(raw.feedback)
      ? (raw.feedback as Record<string, Partial<SectionFeedbackRecord>>)
      : {};
  const feedback: FeedbackStore = {};
  for (const [key, entry] of Object.entries(rawFeedback)) {
    if (!entry || typeof entry !== 'object' || !entry.lessonId || !entry.sectionId) continue;
    feedback[key] = cleanFeedbackRecord({
      lessonId: String(entry.lessonId),
      lessonTitle: typeof entry.lessonTitle === 'string' ? entry.lessonTitle : String(entry.lessonId),
      sectionId: String(entry.sectionId),
      sectionTitle: typeof entry.sectionTitle === 'string' ? entry.sectionTitle : String(entry.sectionId),
      thumbsUp: typeof entry.thumbsUp === 'number' ? Math.max(0, entry.thumbsUp) : 0,
      thumbsDown: typeof entry.thumbsDown === 'number' ? Math.max(0, entry.thumbsDown) : 0,
      userVote: entry.userVote === 'up' || entry.userVote === 'down' ? entry.userVote : undefined,
      notes: Array.isArray(entry.notes)
        ? entry.notes.filter(
            (n): n is FeedbackNote =>
              Boolean(n) &&
              typeof n === 'object' &&
              typeof (n as FeedbackNote).text === 'string' &&
              (n as FeedbackNote).text.trim().length > 0
          )
        : [],
      updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : new Date().toISOString(),
    });
  }

  const language: SupportedLanguage =
    raw.language === 'te' || raw.language === 'hi' || raw.language === 'ta' || raw.language === 'en'
      ? raw.language
      : 'en';
  const theme: ThemePreference =
    raw.theme === 'light' || raw.theme === 'dark' || raw.theme === 'system' ? raw.theme : 'system';
  const textSize: TextSize =
    raw.textSize === 'large' || raw.textSize === 'extra-large' || raw.textSize === 'normal'
      ? raw.textSize
      : 'normal';

  const lastLessonId =
    typeof raw.lastLessonId === 'string' ? raw.lastLessonId : null;

  return buildUserCloudDocument(
    lessons,
    user,
    {
      progressByLessonId: progressMap,
      lastLessonId,
      streakDates: normalizeStreakDates(raw.streakDates),
      reviewSchedule,
      feedback,
      language,
      settings: { theme, textSize },
    },
    typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString()
  );
}

export function mergeCloudDocuments(
  localDoc: UserCloudDocument,
  remoteDoc: UserCloudDocument,
  lessons: Lesson[],
  user: Pick<User, 'uid' | 'email' | 'displayName'>,
  preferRemoteSettings = false
): UserCloudDocument {
  const playableLessons = lessons.filter((l) => !l.comingSoon);
  const mergedProgress: Record<string, SavedLessonProgress> = {};

  for (const lesson of playableLessons) {
    const lEntry = localDoc.lessonProgress[lesson.id];
    const rEntry = remoteDoc.lessonProgress[lesson.id];
    if (lEntry && rEntry) {
      mergedProgress[lesson.id] = mergeTwoLessonEntries(lesson, lEntry, rEntry);
    } else if (lEntry) {
      mergedProgress[lesson.id] = lEntry;
    } else if (rEntry) {
      mergedProgress[lesson.id] = rEntry;
    }
  }

  const mergedStreakDates = normalizeStreakDates([
    ...remoteDoc.streakDates,
    ...localDoc.streakDates,
  ]);

  const mergedReview: SpacedReviewMap = {};
  const reviewKeys = new Set([
    ...Object.keys(remoteDoc.reviewSchedule),
    ...Object.keys(localDoc.reviewSchedule),
  ]);
  for (const lessonId of reviewKeys) {
    const a = localDoc.reviewSchedule[lessonId];
    const b = remoteDoc.reviewSchedule[lessonId];
    if (a && b) {
      const winner =
        a.reviewCount > b.reviewCount
          ? a
          : b.reviewCount > a.reviewCount
            ? b
            : (a.lastReviewedAt ?? a.nextReviewAt) >= (b.lastReviewedAt ?? b.nextReviewAt)
              ? a
              : b;
      mergedReview[lessonId] = cleanReviewEntry({
        ...winner,
        completedAt: Math.min(a.completedAt, b.completedAt),
      });
    } else if (a || b) {
      mergedReview[lessonId] = cleanReviewEntry((a ?? b)!);
    }
  }

  // Ensure every completed lesson has a review schedule
  const now = Date.now();
  for (const lesson of playableLessons) {
    if (mergedProgress[lesson.id]?.lessonCompleted && !mergedReview[lesson.id]) {
      mergedReview[lesson.id] = {
        lessonId: lesson.id,
        completedAt: now,
        nextReviewAt: now + ONE_DAY_MS,
        intervalDays: 1,
        reviewCount: 0,
      };
    }
  }

  const mergedFeedback: FeedbackStore = {};
  const feedbackKeys = new Set([
    ...Object.keys(remoteDoc.feedback),
    ...Object.keys(localDoc.feedback),
  ]);
  for (const key of feedbackKeys) {
    const a = localDoc.feedback[key];
    const b = remoteDoc.feedback[key];
    if (a && b) {
      const noteMap = new Map<string, FeedbackNote>();
      for (const n of [...b.notes, ...a.notes]) {
        noteMap.set(n.id, n);
      }
      mergedFeedback[key] = cleanFeedbackRecord({
        ...b,
        ...a,
        thumbsUp: Math.max(a.thumbsUp, b.thumbsUp),
        thumbsDown: Math.max(a.thumbsDown, b.thumbsDown),
        userVote: a.userVote ?? b.userVote,
        notes: Array.from(noteMap.values()),
        updatedAt: a.updatedAt >= b.updatedAt ? a.updatedAt : b.updatedAt,
      });
    } else if (a || b) {
      mergedFeedback[key] = cleanFeedbackRecord((a ?? b)!);
    }
  }

  const pickSetting = <T extends string>(localVal: T, remoteVal: T, defaultVal: T): T => {
    if (preferRemoteSettings) {
      return remoteVal !== defaultVal ? remoteVal : localVal;
    }
    if (localVal !== defaultVal && remoteVal === defaultVal) return localVal;
    if (remoteVal !== defaultVal && localVal === defaultVal) return remoteVal;
    return localVal !== defaultVal ? localVal : remoteVal;
  };

  return buildUserCloudDocument(lessons, user, {
    progressByLessonId: mergedProgress,
    lastLessonId: localDoc.lastLessonId ?? remoteDoc.lastLessonId,
    streakDates: mergedStreakDates,
    reviewSchedule: mergedReview,
    feedback: mergedFeedback,
    language: pickSetting(localDoc.language, remoteDoc.language, 'en'),
    settings: {
      theme: pickSetting(localDoc.theme, remoteDoc.theme, DEFAULT_SETTINGS.theme),
      textSize: pickSetting(localDoc.textSize, remoteDoc.textSize, DEFAULT_SETTINGS.textSize),
    },
  });
}

export function hasGuestProgressToMerge(docData: UserCloudDocument): boolean {
  if (docData.completedLessonIds.length > 0 || docData.skippedLessonIds.length > 0) {
    return true;
  }
  for (const entry of Object.values(docData.lessonProgress)) {
    if (
      entry.lessonCompleted ||
      entry.skipped ||
      entry.completedStepIds.length > 0 ||
      Object.keys(entry.selectedAnswers).length > 0
    ) {
      return true;
    }
  }
  if (docData.streakDates.length > 0) return true;
  if (Object.keys(docData.feedback).length > 0) return true;
  return false;
}

export function getCloudDocumentSignature(docData: UserCloudDocument): string {
  const { updatedAt: _ignored, ...rest } = docData;
  return JSON.stringify(rest);
}

export function persistCloudDocumentLocally(docData: UserCloudDocument, lessons: Lesson[]): void {
  saveAllLessonProgress(docData.lessonProgress, lessons);
  saveLastLessonId(docData.lastLessonId);
  saveStoredStreakDates(docData.streakDates);
  saveSpacedReviewMap(docData.reviewSchedule);
  saveFeedbackStore(docData.feedback);
  saveLanguage(docData.language);
  saveSettings({ theme: docData.theme, textSize: docData.textSize });
}

export function getLastSyncedUid(): string | null {
  return safeLocalStorageGet(LAST_SYNCED_UID_KEY);
}

export function setLastSyncedUid(uid: string | null): void {
  if (!uid) {
    safeLocalStorageRemove(LAST_SYNCED_UID_KEY);
  } else {
    safeLocalStorageSet(LAST_SYNCED_UID_KEY, uid, { trackFailure: false });
  }
}

export function clearLocalUserSessionData(): void {
  safeLocalStorageRemove(PROGRESS_V2_STORAGE_KEY);
  safeLocalStorageRemove(LAST_LESSON_STORAGE_KEY);
  safeLocalStorageRemove(STREAK_STORAGE_KEY);
  safeLocalStorageRemove(SPACED_REVIEW_STORAGE_KEY);
  safeLocalStorageRemove(FEEDBACK_STORAGE_KEY);
  safeLocalStorageRemove(LAST_SYNCED_UID_KEY);
  for (const key of safeLocalStorageKeys()) {
    if (key.startsWith(LEGACY_PROGRESS_PREFIX)) {
      safeLocalStorageRemove(key);
    }
  }
}

export function readCurrentLocalStorageSnapshot(
  lessons: Lesson[],
  user: Pick<User, 'uid' | 'email' | 'displayName'>,
  progressByLessonId: Record<string, SavedLessonProgress>,
  lastLessonId: string | null,
  language: SupportedLanguage,
  settings: AppSettings
): UserCloudDocument {
  return buildUserCloudDocument(lessons, user, {
    progressByLessonId,
    lastLessonId,
    streakDates: getStoredStreakDates(),
    reviewSchedule: getSpacedReviewMap(),
    feedback: getFeedbackStore(),
    language,
    settings,
  });
}

export async function fetchUserCloudDocument(
  uid: string,
  lessons: Lesson[],
  user: Pick<User, 'uid' | 'email' | 'displayName'>
): Promise<UserCloudDocument | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return normalizeRemoteCloudDocument(snap.data() as Record<string, unknown>, lessons, user);
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) {
      return null;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function writeUserCloudDocument(docData: UserCloudDocument): Promise<void> {
  const path = `users/${docData.uid}`;
  try {
    await setDoc(doc(db, 'users', docData.uid), docData);
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) {
      // Firestore persistent cache queues offline writes automatically
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteUserCloudDocument(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await deleteDoc(doc(db, 'users', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function isOfflineOrUnavailableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = 'code' in error ? String((error as { code?: unknown }).code) : '';
  const message = 'message' in error ? String((error as { message?: unknown }).message).toLowerCase() : '';
  return (
    code === 'unavailable' ||
    code === 'failed-precondition' ||
    message.includes('offline') ||
    message.includes('network')
  );
}

export function mapFirebaseAuthError(error: unknown): string {
  const code =
    error instanceof FirebaseError
      ? error.code
      : error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
      return 'That email or password does not match our records. Try again or use "Forgot password".';
    case 'auth/user-not-found':
      return 'No account was found with that email. Try creating a new account instead.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Please choose a stronger password (at least 6 characters).';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many tries right now. Wait a moment and try again, or reset your password.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'The Google sign-in window was closed before finishing.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in pop-up. Allow pop-ups for this site and try again.';
    case 'auth/network-request-failed':
      return 'You appear to be offline. Check your connection and try again.';
    case 'auth/operation-not-allowed':
      return 'Email and password sign-in needs to be enabled in Firebase Console (Authentication -> Sign-in method). You can also use Google sign-in right now.';
    case 'auth/requires-recent-login':
      return 'For your security, please sign in again before deleting your account.';
    case 'auth/user-disabled':
      return 'This account has been disabled.';
    default:
      return error instanceof Error && error.message
        ? 'Could not complete that request right now. Please try again.'
        : 'Could not complete that request right now. Please try again.';
  }
}
