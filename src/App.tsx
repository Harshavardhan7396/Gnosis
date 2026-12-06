/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { CheckCircle2, Info, LogIn, X } from 'lucide-react';
import { lessons as rawLessons, roadmapLevels as rawRoadmapLevels } from './data/lessons.js';
import type { Lesson, ProgressStep, RoadmapLevel } from './types/lesson';
import { auth, db, OperationType, handleFirestoreError } from './firebase';
import { TopBar, type AppView } from './components/TopBar';
import { StickyStepTracker } from './components/StickyStepTracker';
import { LessonsPage } from './components/LessonsPage';
import { GlossaryPage } from './components/GlossaryPage';
import { PracticeSandboxPage } from './components/PracticeSandboxPage';
import { WhereAmIStuckPage } from './components/WhereAmIStuckPage';
import { CheatSheetPage } from './components/CheatSheetPage';
import { FeedbackDashboardPage } from './components/FeedbackDashboardPage';
import { TranslateAdminPage } from './components/TranslateAdminPage';
import { DebugProgressPage } from './components/DebugProgressPage';
import { FinishScreenPage } from './components/FinishScreenPage';
import { AuthPage } from './components/AuthPage';
import { AccountPage } from './components/AccountPage';
import { HeroSection } from './components/HeroSection';
import { ProgressRow } from './components/ProgressRow';
import { ConceptLessonSections } from './components/ConceptLessonSections';
import { StepSection } from './components/StepSection';
import { PracticeScreen } from './components/PracticeScreen';
import { VocabularySection } from './components/VocabularySection';
import { BranchDiagramSection } from './components/BranchDiagramSection';
import { QuizAndCompletionSection } from './components/QuizAndCompletionSection';
import { CheatSheetModal } from './components/CheatSheetModal';
import { Footer } from './components/Footer';
import { AskGitStartBox } from './components/AskGitStartBox';
import { ContextualAskDrawer } from './components/ContextualAskDrawer';
import { SelectionAskFloatingButton } from './components/SelectionAskFloatingButton';
import { AskContextProvider } from './context/AskContext';
import { SpeechProvider, useSpeech } from './context/SpeechContext';
import {
  LessonTranslationProvider,
  useLessonTranslationSession,
} from './context/LessonTranslationContext';
import {
  getStreakState,
  recordActivityToday,
  computeStreakState,
  type StreakState,
} from './utils/streak';
import {
  getDueReviewLessons,
  recordReviewOutcome,
  removeLessonReviewSchedule,
  scheduleLessonCompletionReview,
  snoozeLessonReview,
  syncCompletedLessonsReview,
  type SpacedReviewMap,
} from './utils/spacedReview';
import { FEEDBACK_UPDATED_EVENT } from './utils/feedback';
import { LanguageBar } from './components/LanguageBar';
import {
  applySettingsToDocument,
  getSavedSettings,
  resolveTheme,
  saveSettings,
  type AppSettings,
  type ResolvedTheme,
  type TextSize,
  type ThemePreference,
} from './utils/settings';
import {
  getSavedLanguage,
  saveLanguage,
  type SupportedLanguage,
} from './utils/lessonTranslation';
import {
  getLessonLockReason,
  getLevelUnlockMap,
  isLessonUnlocked,
} from './utils/lessonUnlock';
import {
  EMPTY_LESSON_PROGRESS,
  LEGACY_PROGRESS_PREFIX,
  computeQuizStats,
  loadAllLessonProgress,
  saveAllLessonProgress,
  saveLastLessonId,
  type SavedLessonProgress,
} from './utils/progressStorage';
import {
  isStorageBlocked,
  probeStorageWritable,
  safeLocalStorageRemove,
  subscribeStorageBlocked,
} from './utils/safeStorage';
import {
  buildUserCloudDocument,
  clearLocalUserSessionData,
  fetchUserCloudDocument,
  getCloudDocumentSignature,
  getLastSyncedUid,
  hasGuestProgressToMerge,
  isOfflineOrUnavailableError,
  mergeCloudDocuments,
  normalizeRemoteCloudDocument,
  persistCloudDocumentLocally,
  readCurrentLocalStorageSnapshot,
  setLastSyncedUid,
  writeUserCloudDocument,
  type UserCloudDocument,
} from './utils/cloudSync';

const lessons = rawLessons as Lesson[];
const roadmapLevels = rawRoadmapLevels as RoadmapLevel[];

const TUTORIAL_SCROLL_STEP_MAP: Array<{ elementId: string; progressStepId: string }> = [
  { elementId: 'hero-overview', progressStepId: 'open-repo' },
  { elementId: 'step-01', progressStepId: 'create-file' },
  { elementId: 'step-02', progressStepId: 'name-write' },
  { elementId: 'step-03', progressStepId: 'commit' },
  { elementId: 'practice', progressStepId: 'commit' },
  { elementId: 'quick-check', progressStepId: 'verify' },
];

const CONCEPT_SCROLL_STEP_MAP: Array<{ elementId: string; progressStepId: string }> = [
  { elementId: 'hero-overview', progressStepId: 'story' },
  { elementId: 'concept-story', progressStepId: 'story' },
  { elementId: 'concept-meaning', progressStepId: 'meaning' },
  { elementId: 'concept-diagram', progressStepId: 'diagram' },
  { elementId: 'concept-where', progressStepId: 'where' },
  { elementId: 'quick-check', progressStepId: 'verify' },
];

function isLessonQuizSolved(lesson: Lesson, selectedAnswers: Record<string, string>): boolean {
  const questionList =
    lesson.quizzes && lesson.quizzes.length > 0
      ? lesson.quizzes
      : lesson.quiz
        ? [lesson.quiz]
        : [];
  if (questionList.length === 0) return false;
  return questionList.every((q, idx) => {
    const key = q.id ?? `q-${idx}`;
    const chosenId = selectedAnswers[key];
    return q.options.some((opt) => opt.id === chosenId && opt.isCorrect);
  });
}

const LESSON_SANDBOX_CHALLENGE: Record<string, string> = {
  'add-first-file': 'challenge-1',
  'what-is-commit': 'challenge-2',
  'create-first-branch': 'challenge-3',
};

function isFeedbackRoute(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.pathname.replace(/\/+$/, '') === '/feedback';
}

function isTranslateAdminRoute(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.pathname.replace(/\/+$/, '') === '/translate-admin';
}

function isDebugProgressRoute(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.pathname.replace(/\/+$/, '') === '/debug-progress';
}

function SpeechRouteSync({
  view,
  lessonId,
  language,
}: {
  view: string;
  lessonId: string;
  language: SupportedLanguage;
}) {
  const { stop } = useSpeech();
  useEffect(() => {
    stop();
  }, [view, lessonId, language, stop]);
  return null;
}

export default function App() {
  const [currentView, setCurrentView] = useState<AppView>(() =>
    isDebugProgressRoute()
      ? 'debug-progress'
      : isTranslateAdminRoute()
        ? 'translate-admin'
        : isFeedbackRoute()
          ? 'feedback'
          : 'lessons'
  );
  const [authInitialMode, setAuthInitialMode] = useState<'signin' | 'signup'>('signin');
  const [focusedGlossaryKey, setFocusedGlossaryKey] = useState<string | null>(null);
  const [sandboxChallengeId, setSandboxChallengeId] = useState<string | null>(null);
  const [activeLessonIndex, setActiveLessonIndex] = useState(0);
  const currentLesson = lessons[activeLessonIndex];

  const [initialLoaded] = useState(() => loadAllLessonProgress(lessons));
  const [progressByLessonId, setProgressByLessonId] = useState<Record<string, SavedLessonProgress>>(
    () => initialLoaded.progressByLessonId
  );
  const [lastLessonId, setLastLessonId] = useState<string | null>(() => initialLoaded.lastLessonId);
  const [storageBlocked, setStorageBlocked] = useState<boolean>(() => isStorageBlocked());
  const [streakState, setStreakState] = useState<StreakState>(() => getStreakState());
  const [spacedReviewMap, setSpacedReviewMap] = useState<SpacedReviewMap>(() => {
    const initialCompleted = lessons
      .filter((l) => !l.comingSoon && initialLoaded.progressByLessonId[l.id]?.lessonCompleted)
      .map((l) => l.id);
    return syncCompletedLessonsReview(initialCompleted);
  });
  const [settings, setSettings] = useState<AppSettings>(() => getSavedSettings());
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(() =>
    resolveTheme(getSavedSettings().theme)
  );
  const [language, setLanguage] = useState<SupportedLanguage>(() => getSavedLanguage());

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudSyncReadyUid, setCloudSyncReadyUid] = useState<string | null>(null);
  const [syncMergedNotice, setSyncMergedNotice] = useState(false);
  const [feedbackVersion, setFeedbackVersion] = useState(0);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [fatalSyncError, setFatalSyncError] = useState<Error | null>(null);

  const latestLocalRef = useRef({
    progressByLessonId,
    lastLessonId,
    language,
    settings,
  });
  latestLocalRef.current = {
    progressByLessonId,
    lastLessonId,
    language,
    settings,
  };

  const lastAppliedSignatureRef = useRef<string | null>(null);
  const lastWrittenSignatureRef = useRef<string | null>(null);

  if (fatalSyncError) {
    throw fatalSyncError;
  }

  useEffect(() => {
    const writable = probeStorageWritable();
    setStorageBlocked(!writable);
    return subscribeStorageBlocked((blocked) => {
      setStorageBlocked(blocked);
    });
  }, []);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    const handleFeedbackUpdated = () => setFeedbackVersion((v) => v + 1);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener(FEEDBACK_UPDATED_EVENT, handleFeedbackUpdated);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener(FEEDBACK_UPDATED_EVENT, handleFeedbackUpdated);
    };
  }, []);

  const applyCloudDocumentToState = useCallback((docData: UserCloudDocument) => {
    const sig = getCloudDocumentSignature(docData);
    lastAppliedSignatureRef.current = sig;
    lastWrittenSignatureRef.current = sig;
    persistCloudDocumentLocally(docData, lessons);
    setProgressByLessonId(docData.lessonProgress);
    setLastLessonId(docData.lastLessonId);
    setStreakState(computeStreakState(docData.streakDates));
    setSpacedReviewMap(docData.reviewSchedule);
    setLanguage(docData.language);
    setSettings({ theme: docData.theme, textSize: docData.textSize });
  }, []);

  useEffect(() => {
    let cancelled = false;
    let unsubscribeSnapshot: (() => void) | null = null;

    const unsubscribeAuth = onAuthStateChanged(auth, async (nextUser) => {
      if (unsubscribeSnapshot) {
        unsubscribeSnapshot();
        unsubscribeSnapshot = null;
      }

      if (!nextUser) {
        if (!cancelled) {
          setUser(null);
          setAuthReady(true);
          setCloudSyncReadyUid(null);
          lastAppliedSignatureRef.current = null;
          lastWrittenSignatureRef.current = null;
        }
        return;
      }

      if (!cancelled) {
        setUser(nextUser);
        setAuthReady(true);
      }

      const prevSyncedUid = getLastSyncedUid();
      const isFirstSignInOnDevice = prevSyncedUid !== nextUser.uid;
      const snapshotInput = latestLocalRef.current;
      const localDoc = readCurrentLocalStorageSnapshot(
        lessons,
        nextUser,
        snapshotInput.progressByLessonId,
        snapshotInput.lastLessonId,
        snapshotInput.language,
        snapshotInput.settings
      );
      const localHadGuestProgress = hasGuestProgressToMerge(localDoc);

      try {
        const remoteDoc = await fetchUserCloudDocument(nextUser.uid, lessons, nextUser);
        if (cancelled) return;

        const emptyRemote = buildUserCloudDocument(lessons, nextUser, {
          progressByLessonId: {},
          lastLessonId: null,
          streakDates: [],
          reviewSchedule: {},
          feedback: {},
          language: 'en',
          settings: { theme: 'system', textSize: 'normal' },
        });

        const mergedDoc = mergeCloudDocuments(
          localDoc,
          remoteDoc ?? emptyRemote,
          lessons,
          nextUser,
          !isFirstSignInOnDevice
        );

        applyCloudDocumentToState(mergedDoc);
        setLastSyncedUid(nextUser.uid);

        const remoteSig = remoteDoc ? getCloudDocumentSignature(remoteDoc) : null;
        const mergedSig = getCloudDocumentSignature(mergedDoc);
        if (!remoteDoc || remoteSig !== mergedSig) {
          await writeUserCloudDocument(mergedDoc);
        }

        if (isFirstSignInOnDevice && localHadGuestProgress) {
          setSyncMergedNotice(true);
        }
      } catch (err) {
        if (!isOfflineOrUnavailableError(err) && !cancelled) {
          setFatalSyncError(
            err instanceof Error ? err : new Error('Could not load your saved account data.')
          );
          return;
        }
      }

      if (cancelled) return;
      setCloudSyncReadyUid(nextUser.uid);

      const userDocRef = doc(db, 'users', nextUser.uid);
      unsubscribeSnapshot = onSnapshot(
        userDocRef,
        (snap) => {
          if (cancelled || !snap.exists()) return;
          const normalized = normalizeRemoteCloudDocument(
            snap.data() as Record<string, unknown>,
            lessons,
            nextUser
          );
          const incomingSig = getCloudDocumentSignature(normalized);
          if (
            incomingSig === lastAppliedSignatureRef.current ||
            incomingSig === lastWrittenSignatureRef.current
          ) {
            return;
          }
          applyCloudDocumentToState(normalized);
        },
        (error) => {
          if (cancelled || isOfflineOrUnavailableError(error)) {
            return;
          }
          try {
            handleFirestoreError(error, OperationType.GET, `users/${nextUser.uid}`);
          } catch (wrapped) {
            setFatalSyncError(
              wrapped instanceof Error ? wrapped : new Error('Could not sync cloud progress.')
            );
          }
        }
      );
    });

    return () => {
      cancelled = true;
      if (unsubscribeSnapshot) unsubscribeSnapshot();
      unsubscribeAuth();
    };
  }, [applyCloudDocumentToState]);

  useEffect(() => {
    if (!user || cloudSyncReadyUid !== user.uid) return;

    const nextDoc = readCurrentLocalStorageSnapshot(
      lessons,
      user,
      progressByLessonId,
      lastLessonId,
      language,
      settings
    );
    const nextSig = getCloudDocumentSignature(nextDoc);

    if (
      nextSig === lastAppliedSignatureRef.current ||
      nextSig === lastWrittenSignatureRef.current
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      lastWrittenSignatureRef.current = nextSig;
      lastAppliedSignatureRef.current = nextSig;
      void writeUserCloudDocument(nextDoc);
    }, 450);

    return () => window.clearTimeout(timer);
  }, [
    user,
    cloudSyncReadyUid,
    progressByLessonId,
    lastLessonId,
    streakState,
    spacedReviewMap,
    language,
    settings,
    feedbackVersion,
  ]);

  const currentProgress = progressByLessonId[currentLesson.id] ?? EMPTY_LESSON_PROGRESS;
  const { completedStepIds, selectedAnswers, lessonCompleted } = currentProgress;

  const [activeProgressStepId, setActiveProgressStepId] = useState<string>(
    currentLesson.progressSteps?.[0]?.id ?? 'story'
  );
  const [showStickyTracker, setShowStickyTracker] = useState(false);
  const [modalMode, setModalMode] = useState<'cheat-sheet' | 'colophon' | null>(null);

  const playableLessons = useMemo(
    () => lessons.filter((lesson) => !lesson.comingSoon),
    []
  );

  const activePlayableIndex = useMemo(() => {
    const idx = playableLessons.findIndex((l) => l.id === currentLesson.id);
    return idx >= 0 ? idx : activeLessonIndex;
  }, [playableLessons, currentLesson.id, activeLessonIndex]);

  const nextPlayableIndex = useMemo(
    () => lessons.findIndex((l, idx) => idx > activeLessonIndex && !l.comingSoon),
    [activeLessonIndex]
  );

  const completedLessonIds = useMemo(
    () =>
      playableLessons
        .filter((lesson) => progressByLessonId[lesson.id]?.lessonCompleted)
        .map((l) => l.id),
    [playableLessons, progressByLessonId]
  );

  const completedLessonsCount = completedLessonIds.length;

  const allLevelsCompleted = useMemo(
    () =>
      roadmapLevels.length > 0 &&
      roadmapLevels.every((level) => {
        const existingLevelLessons = lessons.filter(
          (l) => l.levelId === level.id && !l.comingSoon
        );
        return (
          existingLevelLessons.length > 0 &&
          existingLevelLessons.every((l) => Boolean(progressByLessonId[l.id]?.lessonCompleted))
        );
      }),
    [progressByLessonId]
  );

  const dueReviews = useMemo(
    () => getDueReviewLessons(lessons, completedLessonIds, spacedReviewMap),
    [completedLessonIds, spacedReviewMap]
  );

  const firstUnfinishedIndex = useMemo(() => {
    const unskippedIdx = lessons.findIndex(
      (lesson) =>
        !lesson.comingSoon &&
        !progressByLessonId[lesson.id]?.lessonCompleted &&
        !progressByLessonId[lesson.id]?.skipped
    );
    if (unskippedIdx !== -1) return unskippedIdx;
    return lessons.findIndex(
      (lesson) => !lesson.comingSoon && !progressByLessonId[lesson.id]?.lessonCompleted
    );
  }, [progressByLessonId]);

  const lastPlayableIndex = useMemo(() => {
    for (let i = lessons.length - 1; i >= 0; i--) {
      if (!lessons[i].comingSoon) return i;
    }
    return 0;
  }, []);

  const levelUnlockMap = useMemo(
    () => getLevelUnlockMap(roadmapLevels, lessons, progressByLessonId),
    [progressByLessonId]
  );

  const { unlockedLessonIds, lockReasonByLessonId } = useMemo(() => {
    const unlocked = new Set<string>();
    const reasons: Record<string, string> = {};
    let playableCounter = 0;

    lessons.forEach((lesson, idx) => {
      if (!lesson.comingSoon) {
        playableCounter += 1;
      }
      const lessonNum = lesson.comingSoon ? idx + 1 : playableCounter;
      if (isLessonUnlocked(lesson, idx, lessons, progressByLessonId, levelUnlockMap)) {
        unlocked.add(lesson.id);
      } else {
        reasons[lesson.id] = getLessonLockReason(lesson, lessonNum, levelUnlockMap, lessons);
      }
    });

    return { unlockedLessonIds: unlocked, lockReasonByLessonId: reasons };
  }, [progressByLessonId, levelUnlockMap]);

  const unlockedMaxIndex =
    firstUnfinishedIndex === -1 ? lastPlayableIndex : firstUnfinishedIndex;

  const hasAnyProgress = useMemo(() => {
    if (lastLessonId) return true;
    return playableLessons.some((lesson) => {
      const p = progressByLessonId[lesson.id];
      return Boolean(
        p &&
          (p.lessonCompleted ||
            p.skipped ||
            p.completedStepIds.length > 0 ||
            Object.keys(p.selectedAnswers).length > 0)
      );
    });
  }, [lastLessonId, playableLessons, progressByLessonId]);

  const continueLessonIndex = useMemo(() => {
    if (lastLessonId) {
      const lastIdx = lessons.findIndex((l) => l.id === lastLessonId);
      if (
        lastIdx >= 0 &&
        !lessons[lastIdx]?.comingSoon &&
        unlockedLessonIds.has(lastLessonId) &&
        !progressByLessonId[lastLessonId]?.lessonCompleted
      ) {
        return lastIdx;
      }
    }
    return firstUnfinishedIndex >= 0 ? firstUnfinishedIndex : lastPlayableIndex;
  }, [
    lastLessonId,
    unlockedLessonIds,
    progressByLessonId,
    firstUnfinishedIndex,
    lastPlayableIndex,
  ]);

  const recordLearningActivity = useCallback(() => {
    const updated = recordActivityToday();
    setStreakState(updated);
  }, []);

  const persistLastLessonId = useCallback((lessonId: string) => {
    setLastLessonId(lessonId);
    saveLastLessonId(lessonId);
  }, []);

  const updateLessonProgress = useCallback(
    (lessonId: string, updater: (prev: SavedLessonProgress) => SavedLessonProgress) => {
      setProgressByLessonId((prevMap) => {
        const prevEntry = prevMap[lessonId] ?? EMPTY_LESSON_PROGRESS;
        const nextEntry = updater(prevEntry);
        const nextMap = {
          ...prevMap,
          [lessonId]: nextEntry,
        };
        saveAllLessonProgress(nextMap, lessons);
        return nextMap;
      });
    },
    []
  );

  useEffect(() => {
    setResolvedTheme(applySettingsToDocument(settings));
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleSystemThemeChange = () => {
      if (settings.theme === 'system') {
        setResolvedTheme(applySettingsToDocument(settings));
      }
    };
    mq.addEventListener('change', handleSystemThemeChange);
    return () => mq.removeEventListener('change', handleSystemThemeChange);
  }, [settings]);

  const handleChangeTheme = useCallback((theme: ThemePreference) => {
    setSettings((prev) => ({ ...prev, theme }));
  }, []);

  const handleChangeTextSize = useCallback((textSize: TextSize) => {
    setSettings((prev) => ({ ...prev, textSize }));
  }, []);

  const handleChangeLanguage = useCallback((nextLang: SupportedLanguage) => {
    setLanguage(nextLang);
    saveLanguage(nextLang);
  }, []);

  const {
    activeLesson,
    contextValue: translationContextValue,
    stats: translationStats,
  } = useLessonTranslationSession({
    lesson: currentLesson,
    language,
    enabled: currentView === 'lesson' && language !== 'en',
  });

  useEffect(() => {
    setActiveProgressStepId(currentLesson.progressSteps[0]?.id ?? 'story');
  }, [currentLesson.id, currentLesson.progressSteps]);

  // Scroll-spy for sticky step tracker and synced progress row
  useEffect(() => {
    if (currentView !== 'lesson') {
      setShowStickyTracker(false);
      return;
    }

    const scrollMap =
      currentLesson.kind === 'concept' ? CONCEPT_SCROLL_STEP_MAP : TUTORIAL_SCROLL_STEP_MAP;
    let ticking = false;

    const updateScrollState = () => {
      ticking = false;

      const progressRowEl = document.getElementById('progress-row');
      if (progressRowEl) {
        const rect = progressRowEl.getBoundingClientRect();
        setShowStickyTracker(rect.bottom < 72);
      }

      const nearBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 80;
      if (nearBottom) {
        setActiveProgressStepId('verify');
        return;
      }

      const triggerLine = window.innerHeight * 0.36;
      let currentMatch = scrollMap[0].progressStepId;

      for (const mapping of scrollMap) {
        const el = document.getElementById(mapping.elementId);
        if (el) {
          const rect = el.getBoundingClientRect();
          if (rect.top <= triggerLine) {
            currentMatch = mapping.progressStepId;
          }
        }
      }

      setActiveProgressStepId(currentMatch);
    };

    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(updateScrollState);
      }
    };

    updateScrollState();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [currentLesson.id, currentLesson.kind, currentView]);

  const scrollToId = useCallback((id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      if (isDebugProgressRoute()) {
        setCurrentView('debug-progress');
      } else if (isTranslateAdminRoute()) {
        setCurrentView('translate-admin');
      } else if (isFeedbackRoute()) {
        setCurrentView('feedback');
      } else {
        setCurrentView((prev) =>
          prev === 'feedback' || prev === 'translate-admin' || prev === 'debug-progress'
            ? 'lessons'
            : prev
        );
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const ensureRootPath = useCallback(() => {
    if (typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
  }, []);

  const openLessonAtIndex = useCallback(
    (index: number, scrollTargetId?: string) => {
      const targetLesson = lessons[index];
      if (!targetLesson || targetLesson.comingSoon) return;
      ensureRootPath();
      persistLastLessonId(targetLesson.id);
      setActiveLessonIndex(index);
      setCurrentView('lesson');
      if (scrollTargetId) {
        window.setTimeout(() => scrollToId(scrollTargetId), 60);
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [ensureRootPath, persistLastLessonId, scrollToId]
  );

  const handleOpenLessonsPage = useCallback(() => {
    ensureRootPath();
    setCurrentView('lessons');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [ensureRootPath]);

  const handleOpenGlossary = useCallback(
    (termKey?: string) => {
      ensureRootPath();
      setFocusedGlossaryKey(termKey ? termKey.toLowerCase() : null);
      setCurrentView('glossary');
      if (!termKey) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [ensureRootPath]
  );

  const handleOpenSandbox = useCallback(
    (challengeId?: string) => {
      ensureRootPath();
      setSandboxChallengeId(typeof challengeId === 'string' ? challengeId : null);
      setCurrentView('sandbox');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [ensureRootPath]
  );

  const handleOpenStuck = useCallback(() => {
    ensureRootPath();
    setCurrentView('stuck');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [ensureRootPath]);

  const handleOpenCheatSheet = useCallback(() => {
    ensureRootPath();
    setCurrentView('cheat-sheet');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [ensureRootPath]);

  const handleOpenFinishScreen = useCallback(() => {
    ensureRootPath();
    setCurrentView('finished');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [ensureRootPath]);

  const handleOpenAuth = useCallback(
    (mode: 'signin' | 'signup' = 'signin') => {
      ensureRootPath();
      setAuthInitialMode(mode);
      setCurrentView('auth');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [ensureRootPath]
  );

  const handleOpenAccount = useCallback(() => {
    ensureRootPath();
    setCurrentView('account');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [ensureRootPath]);

  const resetLocalStateAfterSignOut = useCallback(() => {
    clearLocalUserSessionData();
    lastAppliedSignatureRef.current = null;
    lastWrittenSignatureRef.current = null;
    setCloudSyncReadyUid(null);
    setSyncMergedNotice(false);
    setProgressByLessonId({});
    setLastLessonId(null);
    setStreakState({ streakDays: 0, practicedToday: false, totalActiveDays: 0 });
    setSpacedReviewMap({});
  }, []);

  const handleSignOut = useCallback(async () => {
    if (user && cloudSyncReadyUid === user.uid) {
      const latestDoc = readCurrentLocalStorageSnapshot(
        lessons,
        user,
        latestLocalRef.current.progressByLessonId,
        latestLocalRef.current.lastLessonId,
        latestLocalRef.current.language,
        latestLocalRef.current.settings
      );
      const latestSig = getCloudDocumentSignature(latestDoc);
      if (latestSig !== lastWrittenSignatureRef.current) {
        lastWrittenSignatureRef.current = latestSig;
        await writeUserCloudDocument(latestDoc);
      }
    }
    await signOut(auth);
    resetLocalStateAfterSignOut();
    ensureRootPath();
    setCurrentView('lessons');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [user, cloudSyncReadyUid, resetLocalStateAfterSignOut, ensureRootPath]);

  const handleAccountDeleted = useCallback(() => {
    resetLocalStateAfterSignOut();
    setUser(null);
    ensureRootPath();
    setCurrentView('lessons');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [resetLocalStateAfterSignOut, ensureRootPath]);

  const handleStartLearning = () => {
    if (
      currentView === 'lessons' ||
      currentView === 'glossary' ||
      currentView === 'sandbox' ||
      currentView === 'stuck' ||
      currentView === 'cheat-sheet' ||
      currentView === 'feedback' ||
      currentView === 'translate-admin' ||
      currentView === 'debug-progress' ||
      currentView === 'finished' ||
      currentView === 'auth' ||
      currentView === 'account'
    ) {
      openLessonAtIndex(continueLessonIndex);
    } else {
      scrollToId(currentLesson.kind === 'concept' ? 'concept-story' : 'step-01');
    }
  };

  const markStepCompleted = (progressId: string) => {
    recordLearningActivity();
    persistLastLessonId(currentLesson.id);
    updateLessonProgress(currentLesson.id, (prev) => ({
      ...prev,
      completedStepIds: prev.completedStepIds.includes(progressId)
        ? prev.completedStepIds
        : [...prev.completedStepIds, progressId],
    }));
  };

  const handleSelectProgressStep = (step: ProgressStep) => {
    setActiveProgressStepId(step.id);
    scrollToId(step.targetId);
  };

  const handleStepActionComplete = (stepId: string) => {
    if (stepId === 'step-01') {
      markStepCompleted('open-repo');
      markStepCompleted('create-file');
    } else if (stepId === 'step-02') {
      markStepCompleted('name-write');
    } else if (stepId === 'step-03') {
      markStepCompleted('commit');
    }
  };

  const handleSelectQuizAnswer = (questionKey: string, optionId: string) => {
    recordLearningActivity();
    persistLastLessonId(currentLesson.id);
    const nextAnswers = {
      ...selectedAnswers,
      [questionKey]: optionId,
    };
    const allSolved = isLessonQuizSolved(currentLesson, nextAnswers);
    const stats = computeQuizStats(currentLesson, nextAnswers);

    updateLessonProgress(currentLesson.id, (prev) => ({
      ...prev,
      selectedAnswers: nextAnswers,
      quizScore: stats.quizScore,
      quizTotal: stats.quizTotal,
      completedStepIds:
        allSolved && !prev.completedStepIds.includes('verify')
          ? [...prev.completedStepIds, 'verify']
          : prev.completedStepIds,
    }));

    if (allSolved) {
      setActiveProgressStepId('verify');
    }
  };

  const handleCompleteLesson = () => {
    recordLearningActivity();
    persistLastLessonId(currentLesson.id);
    const allStepIds = currentLesson.progressSteps.map((s) => s.id);
    const stats = computeQuizStats(currentLesson, selectedAnswers);
    updateLessonProgress(currentLesson.id, (prev) => ({
      ...prev,
      completedStepIds: allStepIds,
      quizScore: stats.quizScore,
      quizTotal: stats.quizTotal,
      lessonCompleted: true,
      skipped: false,
    }));
    const wouldCompleteAllLevels =
      roadmapLevels.length > 0 &&
      roadmapLevels.every((level) => {
        const existingLevelLessons = lessons.filter(
          (l) => l.levelId === level.id && !l.comingSoon
        );
        return (
          existingLevelLessons.length > 0 &&
          existingLevelLessons.every(
            (l) => l.id === currentLesson.id || Boolean(progressByLessonId[l.id]?.lessonCompleted)
          )
        );
      });

    setSpacedReviewMap(scheduleLessonCompletionReview(currentLesson.id));
    setActiveProgressStepId(
      currentLesson.progressSteps[currentLesson.progressSteps.length - 1]?.id ?? 'verify'
    );

    if (!allLevelsCompleted && wouldCompleteAllLevels) {
      ensureRootPath();
      setCurrentView('finished');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSkipLevel = useCallback((levelId: string) => {
    const levelLessons = lessons.filter((l) => l.levelId === levelId && !l.comingSoon);
    if (levelLessons.length === 0) return;

    setProgressByLessonId((prevMap) => {
      const nextMap: Record<string, SavedLessonProgress> = { ...prevMap };
      for (const lesson of levelLessons) {
        const existing = nextMap[lesson.id] ?? EMPTY_LESSON_PROGRESS;
        if (!existing.lessonCompleted) {
          nextMap[lesson.id] = {
            ...existing,
            skipped: true,
          };
        }
      }
      saveAllLessonProgress(nextMap, lessons);
      return nextMap;
    });
  }, []);

  const handleCompleteSpacedReview = useCallback((lessonId: string, allCorrect: boolean) => {
    const { map } = recordReviewOutcome(lessonId, allCorrect);
    setSpacedReviewMap(map);
  }, []);

  const handleSnoozeSpacedReview = useCallback((lessonId: string) => {
    setSpacedReviewMap(snoozeLessonReview(lessonId));
  }, []);

  const handleSandboxChallengeCompleted = useCallback(
    (challengeId: string) => {
      recordLearningActivity();
      const targetMapping: Record<string, { lessonId: string; stepIds: string[] }> = {
        'challenge-1': {
          lessonId: 'add-first-file',
          stepIds: ['open-repo', 'create-file', 'name-write', 'commit'],
        },
        'challenge-2': {
          lessonId: 'what-is-commit',
          stepIds: ['story', 'meaning', 'where'],
        },
        'challenge-3': {
          lessonId: 'create-first-branch',
          stepIds: ['open-repo', 'create-file', 'name-write'],
        },
        'challenge-4': {
          lessonId: 'create-first-branch',
          stepIds: ['commit'],
        },
      };

      const entry = targetMapping[challengeId];
      if (!entry) return;

      updateLessonProgress(entry.lessonId, (prev) => {
        const merged = Array.from(new Set([...prev.completedStepIds, ...entry.stepIds]));
        return {
          ...prev,
          completedStepIds: merged,
        };
      });
    },
    [recordLearningActivity, updateLessonProgress]
  );

  const handleResetProgress = () => {
    updateLessonProgress(currentLesson.id, () => EMPTY_LESSON_PROGRESS);
    setSpacedReviewMap(removeLessonReviewSchedule(currentLesson.id));
    setActiveProgressStepId(currentLesson.progressSteps[0]?.id ?? 'story');
    safeLocalStorageRemove(`${LEGACY_PROGRESS_PREFIX}${currentLesson.id}`);
  };

  const currentCloudSnapshot = useMemo(() => {
    if (!user) return null;
    return readCurrentLocalStorageSnapshot(
      lessons,
      user,
      progressByLessonId,
      lastLessonId,
      language,
      settings
    );
  }, [user, progressByLessonId, lastLessonId, language, settings, streakState, spacedReviewMap, feedbackVersion]);

  const quizSolved = isLessonQuizSolved(currentLesson, selectedAnswers);
  const currentLessonTitle =
    currentView === 'lessons'
      ? 'GitStart Beginner Learning Path'
      : currentView === 'glossary'
        ? 'Plain-English GitHub Glossary'
        : currentView === 'sandbox'
          ? 'Practice Sandbox'
          : currentView === 'stuck'
            ? 'Where am I stuck? Troubleshooting Guide'
            : currentView === 'cheat-sheet'
              ? 'Personal GitHub Cheat Sheet'
              : currentView === 'feedback'
                ? 'Learner Feedback'
                : currentView === 'translate-admin'
                  ? 'Translation Admin'
                  : currentView === 'debug-progress'
                    ? 'Progress Debug Report'
                    : currentView === 'finished'
                      ? 'You finished GitStart'
                      : currentView === 'auth'
                        ? 'Sign in or create account'
                        : currentView === 'account'
                          ? 'Your Account'
                          : `Lesson ${String(activeLessonIndex + 1).padStart(2, '0')}: ${currentLesson.cardTitle}`;

  return (
    <SpeechProvider language={language}>
      <SpeechRouteSync view={currentView} lessonId={currentLesson.id} language={language} />
      <AskContextProvider
        currentLessonTitle={currentLessonTitle}
        onOpenGlossary={handleOpenGlossary}
      >
        <div id="top" className="min-h-screen flex flex-col bg-surface text-on-surface overflow-x-clip">
        <TopBar
          currentView={currentView}
          lessons={lessons}
          activeLessonIndex={activeLessonIndex}
          completedLessonsCount={completedLessonsCount}
          streakDays={streakState.streakDays}
          settings={settings}
          resolvedTheme={resolvedTheme}
          onChangeTheme={handleChangeTheme}
          onChangeTextSize={handleChangeTextSize}
          language={language}
          onChangeLanguage={handleChangeLanguage}
          onOpenLessonsPage={handleOpenLessonsPage}
          onOpenGlossary={() => handleOpenGlossary()}
          onOpenSandbox={() => handleOpenSandbox()}
          onOpenStuck={handleOpenStuck}
          onOpenCheatSheet={handleOpenCheatSheet}
          onStartLearning={handleStartLearning}
          completedStepIds={completedStepIds}
          quizSolved={quizSolved}
          lessonCompleted={lessonCompleted}
          onResetProgress={handleResetProgress}
          user={user}
          authReady={authReady}
          onOpenAuth={handleOpenAuth}
          onOpenAccount={handleOpenAccount}
          onSignOut={handleSignOut}
        />

        {currentView === 'lesson' && (
          <StickyStepTracker
            visible={showStickyTracker}
            steps={activeLesson.progressSteps}
            activeStepId={activeProgressStepId}
            completedStepIds={completedStepIds}
            onSelectStep={handleSelectProgressStep}
          />
        )}

        <main className="w-full flex-1 pt-16 bg-surface">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-12 py-6 sm:py-8">
            {storageBlocked && !user && (
              <div
                role="status"
                aria-live="polite"
                className="mb-4 rounded-xl border border-outline-variant/55 bg-surface-container-low/85 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-on-surface leading-relaxed shadow-[0_2px_10px_-2px_rgba(28,25,23,0.04)]"
              >
                <div className="flex items-start gap-3">
                  <Info className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                  <p>
                    Your browser is not saving your progress. Open this site in Chrome or Safari, or
                    sign in to save it.
                  </p>
                </div>
                {currentView !== 'auth' && (
                  <button
                    type="button"
                    onClick={() => handleOpenAuth('signin')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary-container text-on-primary text-xs font-medium hover:bg-primary transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>Sign in</span>
                  </button>
                )}
              </div>
            )}

            {authReady && !user && currentView !== 'auth' && (
              <div
                role="status"
                aria-live="polite"
                className="mb-6 rounded-xl border border-outline-variant/45 bg-surface-container-lowest px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-on-surface leading-relaxed shadow-[0_2px_10px_-2px_rgba(28,25,23,0.04)]"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Info className="w-4 h-4 text-primary shrink-0" />
                  <p>Sign in to save your progress on every device.</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleOpenAuth('signin')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-primary/35 bg-primary-fixed/25 text-primary text-xs font-medium hover:bg-primary-fixed/45 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign in</span>
                </button>
              </div>
            )}

            {syncMergedNotice && user && (
              <div
                role="status"
                aria-live="polite"
                className="mb-6 rounded-xl border border-secondary/40 bg-secondary-container/35 px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm text-on-secondary-container leading-relaxed"
              >
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-secondary shrink-0" />
                  <p>We saved your progress to your account.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSyncMergedNotice(false)}
                  aria-label="Dismiss message"
                  className="p-1 rounded-md hover:bg-secondary/15 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {currentView === 'auth' ? (
              <AuthPage
                initialMode={authInitialMode}
                onSuccess={handleOpenLessonsPage}
                onBackToLessons={handleOpenLessonsPage}
              />
            ) : currentView === 'account' && user && currentCloudSnapshot ? (
              <AccountPage
                user={user}
                cloudSnapshot={currentCloudSnapshot}
                totalAvailableLessons={playableLessons.length}
                streakState={streakState}
                isOnline={isOnline}
                onSignOut={handleSignOut}
                onAccountDeleted={handleAccountDeleted}
                onBackToLessons={handleOpenLessonsPage}
              />
            ) : currentView === 'lessons' ? (
              <LessonsPage
                levels={roadmapLevels}
                lessons={lessons}
                progressByLessonId={progressByLessonId}
                continueLessonIndex={continueLessonIndex}
                hasAnyProgress={hasAnyProgress}
                streakState={streakState}
                dueReviews={dueReviews}
                onCompleteReview={handleCompleteSpacedReview}
                onSnoozeReview={handleSnoozeSpacedReview}
                onRevisitSection={(idx, targetId) => openLessonAtIndex(idx, targetId)}
                onSelectLesson={(idx) => openLessonAtIndex(idx)}
                onSkipLevel={handleSkipLevel}
                onOpenSandbox={() => handleOpenSandbox()}
                onOpenFinishScreen={handleOpenFinishScreen}
              />
            ) : currentView === 'glossary' ? (
              <GlossaryPage
                lessons={lessons}
                unlockedMaxIndex={unlockedMaxIndex}
                unlockedLessonIds={unlockedLessonIds}
                lockReasonByLessonId={lockReasonByLessonId}
                focusedTermKey={focusedGlossaryKey}
                onSelectLesson={(idx) => openLessonAtIndex(idx)}
                onBackToLessons={handleOpenLessonsPage}
              />
            ) : currentView === 'sandbox' ? (
              <PracticeSandboxPage
                onBackToLessons={handleOpenLessonsPage}
                onChallengeCompleted={handleSandboxChallengeCompleted}
                initialChallengeId={sandboxChallengeId}
              />
            ) : currentView === 'stuck' ? (
              <WhereAmIStuckPage
                onBackToLessons={handleOpenLessonsPage}
                onOpenSandbox={() => handleOpenSandbox()}
              />
            ) : currentView === 'cheat-sheet' ? (
              <CheatSheetPage
                lessons={lessons}
                completedLessonIds={completedLessonIds}
                onBackToLessons={handleOpenLessonsPage}
                onOpenLesson={(idx) => openLessonAtIndex(idx)}
                onOpenGlossaryTerm={(termKey) => handleOpenGlossary(termKey)}
              />
            ) : currentView === 'feedback' ? (
              <FeedbackDashboardPage
                lessons={lessons}
                onBackToApp={handleOpenLessonsPage}
                onOpenLesson={(idx) => openLessonAtIndex(idx)}
              />
            ) : currentView === 'translate-admin' ? (
              <TranslateAdminPage
                lessons={lessons}
                onBackToApp={handleOpenLessonsPage}
              />
            ) : currentView === 'debug-progress' ? (
              <DebugProgressPage
                levels={roadmapLevels}
                lessons={lessons}
                progressByLessonId={progressByLessonId}
                storageBlocked={storageBlocked}
                migratedIds={initialLoaded.migratedIds}
                ignoredIds={initialLoaded.ignoredIds}
                onBackToApp={handleOpenLessonsPage}
              />
            ) : currentView === 'finished' ? (
              <FinishScreenPage
                levels={roadmapLevels}
                onOpenCheatSheet={handleOpenCheatSheet}
                onBackToLessons={handleOpenLessonsPage}
              />
            ) : (
              <LessonTranslationProvider value={translationContextValue}>
                <div className="flex flex-col w-full" data-ask-selectable="true">
                  <LanguageBar
                    lessonId={currentLesson.id}
                    lessonTitle={currentLesson.cardTitle}
                    language={language}
                    onChangeLanguage={handleChangeLanguage}
                    readyCount={translationStats.ready}
                    totalCount={translationStats.total}
                    activeCount={translationStats.active}
                  />

                  <HeroSection
                    key={`hero-${activeLesson.id}-${language}`}
                    lesson={activeLesson}
                    lessonIndex={activePlayableIndex}
                    totalLessons={playableLessons.length}
                    onBackToLessons={handleOpenLessonsPage}
                    onStartStepOne={() => {
                      if (activeLesson.kind === 'concept') {
                        markStepCompleted('story');
                        setActiveProgressStepId('story');
                        scrollToId('concept-story');
                      } else {
                        markStepCompleted('open-repo');
                        setActiveProgressStepId('create-file');
                        scrollToId('step-01');
                      }
                    }}
                    onJumpToVocabulary={() =>
                      scrollToId(activeLesson.kind === 'concept' ? 'quick-check' : 'vocabulary')
                    }
                  />

                  <ProgressRow
                    steps={activeLesson.progressSteps}
                    activeStepId={activeProgressStepId}
                    completedStepIds={completedStepIds}
                    onSelectStep={handleSelectProgressStep}
                  />

                  {activeLesson.kind === 'concept' && activeLesson.concept ? (
                    <ConceptLessonSections
                      key={`concept-${activeLesson.id}-${language}`}
                      lessonId={activeLesson.id}
                      lessonTitle={activeLesson.cardTitle}
                      concept={activeLesson.concept}
                      onSectionInteracted={(stepId) => markStepCompleted(stepId)}
                    />
                  ) : (
                    <>
                      {activeLesson.steps && (
                        <StepSection
                          key={`steps-${activeLesson.id}-${language}`}
                          lessonId={activeLesson.id}
                          lessonTitle={activeLesson.cardTitle}
                          steps={activeLesson.steps}
                          onStepActionComplete={handleStepActionComplete}
                        />
                      )}

                      {activeLesson.practice && (
                        <PracticeScreen
                          key={`practice-${activeLesson.id}-${language}`}
                          lessonId={activeLesson.id}
                          lessonTitle={activeLesson.cardTitle}
                          data={activeLesson.practice}
                          onPracticeComplete={() => handleStepActionComplete('step-03')}
                        />
                      )}

                      {activeLesson.vocabulary && (
                        <VocabularySection
                          lessonId={activeLesson.id}
                          lessonTitle={activeLesson.cardTitle}
                          eyebrow={activeLesson.vocabulary.eyebrow}
                          title={activeLesson.vocabulary.title}
                          subtitle={activeLesson.vocabulary.subtitle}
                          cards={activeLesson.vocabulary.cards}
                        />
                      )}

                      {activeLesson.diagram && (
                        <BranchDiagramSection
                          key={`diagram-${activeLesson.id}-${language}`}
                          lessonId={activeLesson.id}
                          lessonTitle={activeLesson.cardTitle}
                          data={activeLesson.diagram}
                        />
                      )}
                    </>
                  )}

                  <QuizAndCompletionSection
                    key={`quiz-${activeLesson.id}-${language}`}
                    lessonId={activeLesson.id}
                    lessonTitle={activeLesson.cardTitle}
                    lessonNumber={activePlayableIndex + 1}
                    quiz={activeLesson.quiz}
                    quizzes={activeLesson.quizzes}
                    completion={activeLesson.completion}
                    selectedAnswers={selectedAnswers}
                    onSelectAnswer={handleSelectQuizAnswer}
                    lessonCompleted={lessonCompleted}
                    onCompleteLesson={handleCompleteLesson}
                    hasNextLesson={nextPlayableIndex !== -1}
                    onNextLesson={() => {
                      if (nextPlayableIndex !== -1) {
                        openLessonAtIndex(nextPlayableIndex);
                      }
                    }}
                    onBackToLessons={handleOpenLessonsPage}
                    onTryItYourself={
                      LESSON_SANDBOX_CHALLENGE[activeLesson.id]
                        ? () => handleOpenSandbox(LESSON_SANDBOX_CHALLENGE[activeLesson.id])
                        : undefined
                    }
                    allCourseCompleted={allLevelsCompleted}
                    onOpenFinishScreen={handleOpenFinishScreen}
                  />
                </div>
              </LessonTranslationProvider>
            )}
          </div>
        </main>

        <Footer
          onOpenLessonsPage={handleOpenLessonsPage}
          onOpenGlossary={() => handleOpenGlossary()}
          onOpenSandbox={() => handleOpenSandbox()}
          onOpenStuck={handleOpenStuck}
          onOpenCheatSheet={handleOpenCheatSheet}
          onOpenColophon={() => setModalMode('colophon')}
        />

        <CheatSheetModal mode={modalMode} onClose={() => setModalMode(null)} />
        <SelectionAskFloatingButton />
        <ContextualAskDrawer />
        <AskGitStartBox />
      </div>
      </AskContextProvider>
    </SpeechProvider>
  );
}
