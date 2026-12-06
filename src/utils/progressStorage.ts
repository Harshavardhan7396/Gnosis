import type { Lesson } from '../types/lesson';
import {
  safeLocalStorageGet,
  safeLocalStorageKeys,
  safeLocalStorageRemove,
  safeLocalStorageSet,
} from './safeStorage';

export const PROGRESS_V2_STORAGE_KEY = 'gitstart-progress-v2';
export const LEGACY_PROGRESS_PREFIX = 'gitstart-progress-v1:';
export const LAST_LESSON_STORAGE_KEY = 'gitstart-last-lesson-v1';

export interface SavedLessonProgress {
  completedStepIds: string[];
  selectedAnswers: Record<string, string>;
  quizScore: number;
  quizTotal: number;
  lessonCompleted: boolean;
  skipped?: boolean;
}

export const EMPTY_LESSON_PROGRESS: SavedLessonProgress = {
  completedStepIds: [],
  selectedAnswers: {},
  quizScore: 0,
  quizTotal: 0,
  lessonCompleted: false,
  skipped: false,
};

/**
 * Migration map from historical / renamed / replaced lesson IDs (and slugs)
 * to current stable lesson IDs.
 */
export const LESSON_ID_MIGRATION_MAP: Record<string, string> = {
  // Level 1 historical slugs / IDs
  'create-your-free-account': 'create-free-account',
  'what-is-a-repository': 'what-is-repository',
  'add-your-first-file': 'add-first-file',
  'what-is-a-commit': 'what-is-commit',
  'what-is-a-branch': 'create-first-branch',
  'what-is-branch': 'create-first-branch',
  // Level 2 historical IDs
  'what-is-a-pull-request': 'pull-requests',
  'what-is-pull-request': 'pull-requests',
  'fork-clone': 'fork-and-clone',
  'what-are-fork-and-clone': 'fork-and-clone',
  'what-is-fork-and-clone': 'fork-and-clone',
  'what-is-an-issue': 'issues',
  'what-is-issue': 'issues',
  'issues-and-bugs': 'issues',
  // Level 3 historical / replaced tab IDs
  'repository-tabs': 'tabs-at-a-glance',
  'tabs-overview': 'tabs-at-a-glance',
  actions: 'actions-tab',
  'github-actions': 'actions-tab',
  projects: 'projects-tab',
  wiki: 'wiki-tab',
  security: 'security-and-quality-tab',
  'security-tab': 'security-and-quality-tab',
  insights: 'insights-tab',
  settings: 'settings-tab',
  agents: 'agents-tab',
  // Level 4 historical IDs
  release: 'releases',
  pages: 'github-pages',
  gist: 'gists',
  profile: 'profile-readme',
  // Level 5 historical IDs
  'git-install': 'install-git',
  clone: 'clone-local',
  'clone-to-computer': 'clone-local',
  'clone-to-your-computer': 'clone-local',
  'git-clone': 'clone-local',
  'add-commit': 'add-and-commit',
  'push-pull': 'push-and-pull',
};

interface RawStoredProgressEntry {
  completedStepIds?: unknown;
  selectedAnswers?: unknown;
  selectedOptionId?: unknown;
  quizScore?: unknown;
  quizTotal?: unknown;
  lessonCompleted?: unknown;
  skipped?: unknown;
}

interface StoredProgressV2Payload {
  version: 2;
  lessons: Record<string, SavedLessonProgress>;
}

export interface LoadedProgressResult {
  progressByLessonId: Record<string, SavedLessonProgress>;
  lastLessonId: string | null;
  migratedIds: Array<{ from: string; to: string }>;
  ignoredIds: string[];
}

export function computeQuizStats(
  lesson: Lesson,
  selectedAnswers: Record<string, string>
): { quizScore: number; quizTotal: number } {
  const questionList =
    lesson.quizzes && lesson.quizzes.length > 0
      ? lesson.quizzes
      : lesson.quiz
        ? [lesson.quiz]
        : [];
  if (questionList.length === 0) {
    return { quizScore: 0, quizTotal: 0 };
  }
  const quizScore = questionList.reduce((acc, q, idx) => {
    const key = q.id ?? `q-${idx}`;
    const chosenId = selectedAnswers[key];
    const isCorrect = q.options.some((opt) => opt.id === chosenId && opt.isCorrect);
    return acc + (isCorrect ? 1 : 0);
  }, 0);
  return { quizScore, quizTotal: questionList.length };
}

function normalizeAnswers(raw: RawStoredProgressEntry): Record<string, string> {
  if (raw.selectedAnswers && typeof raw.selectedAnswers === 'object' && !Array.isArray(raw.selectedAnswers)) {
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw.selectedAnswers as Record<string, unknown>)) {
      if (typeof v === 'string') {
        clean[k] = v;
      }
    }
    return clean;
  }
  if (typeof raw.selectedOptionId === 'string' && raw.selectedOptionId) {
    return { 'q-0': raw.selectedOptionId };
  }
  return {};
}

function normalizeEntry(lesson: Lesson, raw: RawStoredProgressEntry): SavedLessonProgress {
  const completedStepIds = Array.isArray(raw.completedStepIds)
    ? Array.from(
        new Set(raw.completedStepIds.filter((s): s is string => typeof s === 'string'))
      )
    : [];
  const selectedAnswers = normalizeAnswers(raw);
  const stats = computeQuizStats(lesson, selectedAnswers);
  const lessonCompleted = Boolean(raw.lessonCompleted);
  const skipped = !lessonCompleted && Boolean(raw.skipped);

  return {
    completedStepIds,
    selectedAnswers,
    quizScore: typeof raw.quizScore === 'number' ? raw.quizScore : stats.quizScore,
    quizTotal: typeof raw.quizTotal === 'number' ? raw.quizTotal : stats.quizTotal,
    lessonCompleted,
    skipped,
  };
}

function mergeProgressEntries(
  lesson: Lesson,
  a: SavedLessonProgress,
  b: SavedLessonProgress
): SavedLessonProgress {
  const completedStepIds = Array.from(new Set([...a.completedStepIds, ...b.completedStepIds]));
  const selectedAnswers = { ...a.selectedAnswers, ...b.selectedAnswers };
  const stats = computeQuizStats(lesson, selectedAnswers);
  const lessonCompleted = Boolean(a.lessonCompleted || b.lessonCompleted);
  const skipped = !lessonCompleted && Boolean(a.skipped || b.skipped);

  return {
    completedStepIds,
    selectedAnswers,
    quizScore: stats.quizTotal > 0 ? stats.quizScore : Math.max(a.quizScore, b.quizScore),
    quizTotal: stats.quizTotal > 0 ? stats.quizTotal : Math.max(a.quizTotal, b.quizTotal),
    lessonCompleted,
    skipped,
  };
}

export function migrateLessonId(rawId: string): string {
  return LESSON_ID_MIGRATION_MAP[rawId] ?? rawId;
}

export function saveAllLessonProgress(
  progressByLessonId: Record<string, SavedLessonProgress>,
  lessons?: Lesson[]
): boolean {
  const validIds = lessons
    ? new Set(lessons.filter((l) => !l.comingSoon).map((l) => l.id))
    : null;

  const cleanLessons: Record<string, SavedLessonProgress> = {};
  for (const [id, entry] of Object.entries(progressByLessonId)) {
    if (validIds && !validIds.has(id)) continue;
    cleanLessons[id] = {
      completedStepIds: entry.completedStepIds,
      selectedAnswers: entry.selectedAnswers,
      quizScore: entry.quizScore,
      quizTotal: entry.quizTotal,
      lessonCompleted: Boolean(entry.lessonCompleted),
      skipped: !entry.lessonCompleted && Boolean(entry.skipped),
    };
  }

  const payload: StoredProgressV2Payload = {
    version: 2,
    lessons: cleanLessons,
  };

  return safeLocalStorageSet(PROGRESS_V2_STORAGE_KEY, JSON.stringify(payload));
}

export function saveLastLessonId(lessonId: string | null): boolean {
  if (!lessonId) {
    return safeLocalStorageRemove(LAST_LESSON_STORAGE_KEY);
  }
  return safeLocalStorageSet(LAST_LESSON_STORAGE_KEY, lessonId);
}

export function loadAllLessonProgress(lessons: Lesson[]): LoadedProgressResult {
  const validPlayableById = new Map<string, Lesson>(
    lessons.filter((l) => !l.comingSoon).map((l) => [l.id, l])
  );

  const progressByLessonId: Record<string, SavedLessonProgress> = {};
  const migratedIds: Array<{ from: string; to: string }> = [];
  const ignoredIds: string[] = [];
  let needsV2Persist = false;

  const processRawEntry = (rawId: string, rawObj: RawStoredProgressEntry, fromLegacyKey: boolean) => {
    const targetId = migrateLessonId(rawId);
    if (targetId !== rawId) {
      migratedIds.push({ from: rawId, to: targetId });
      needsV2Persist = true;
    }

    const lesson = validPlayableById.get(targetId);
    if (!lesson) {
      ignoredIds.push(rawId);
      needsV2Persist = true;
      return;
    }

    const normalized = normalizeEntry(lesson, rawObj);
    const existing = progressByLessonId[targetId];
    progressByLessonId[targetId] = existing
      ? mergeProgressEntries(lesson, existing, normalized)
      : normalized;

    if (fromLegacyKey) {
      needsV2Persist = true;
    }
  };

  // 1. Read V2 payload if present
  const rawV2 = safeLocalStorageGet(PROGRESS_V2_STORAGE_KEY);
  if (rawV2) {
    try {
      const parsed = JSON.parse(rawV2) as Partial<StoredProgressV2Payload> | Record<string, RawStoredProgressEntry>;
      const lessonsSource =
        parsed &&
        typeof parsed === 'object' &&
        'lessons' in parsed &&
        parsed.lessons &&
        typeof parsed.lessons === 'object'
          ? (parsed.lessons as Record<string, RawStoredProgressEntry>)
          : (parsed as Record<string, RawStoredProgressEntry>);

      if (lessonsSource && typeof lessonsSource === 'object') {
        for (const [rawId, rawObj] of Object.entries(lessonsSource)) {
          if (!rawObj || typeof rawObj !== 'object') continue;
          processRawEntry(rawId, rawObj, false);
        }
      }
    } catch {
      // Ignore malformed JSON in storage
    }
  }

  // 2. Scan legacy gitstart-progress-v1:<lessonId> keys (catches renamed/replaced IDs too)
  const keysToClean: string[] = [];
  const allKeys = safeLocalStorageKeys();
  for (const key of allKeys) {
    if (!key.startsWith(LEGACY_PROGRESS_PREFIX)) continue;
    const rawId = key.slice(LEGACY_PROGRESS_PREFIX.length);
    if (!rawId) continue;

    const rawValue = safeLocalStorageGet(key);
    if (!rawValue) continue;
    try {
      const parsed = JSON.parse(rawValue) as RawStoredProgressEntry;
      if (parsed && typeof parsed === 'object') {
        processRawEntry(rawId, parsed, true);
        keysToClean.push(key);
      }
    } catch {
      // Ignore malformed legacy entry
    }
  }

  // Fallback check for explicit current lesson keys in case storage.key() iteration isn't supported
  for (const lesson of lessons) {
    const legacyKey = `${LEGACY_PROGRESS_PREFIX}${lesson.id}`;
    if (keysToClean.includes(legacyKey)) continue;
    const rawValue = safeLocalStorageGet(legacyKey);
    if (!rawValue) continue;
    try {
      const parsed = JSON.parse(rawValue) as RawStoredProgressEntry;
      if (parsed && typeof parsed === 'object') {
        processRawEntry(lesson.id, parsed, true);
        keysToClean.push(legacyKey);
      }
    } catch {
      // Ignore malformed legacy entry
    }
  }

  // 3. Migrate / prune persisted V2 store cleanly
  if (needsV2Persist && Object.keys(progressByLessonId).length > 0) {
    saveAllLessonProgress(progressByLessonId, lessons);
  }
  for (const oldKey of keysToClean) {
    // Only remove renamed/legacy keys once V2 has been written safely
    if (needsV2Persist && Object.keys(progressByLessonId).length > 0) {
      safeLocalStorageRemove(oldKey);
    }
  }

  // 4. Read & validate lastLessonId
  let lastLessonId: string | null = null;
  const rawLastLessonId = safeLocalStorageGet(LAST_LESSON_STORAGE_KEY);
  if (rawLastLessonId) {
    const migratedLast = migrateLessonId(rawLastLessonId);
    if (validPlayableById.has(migratedLast)) {
      lastLessonId = migratedLast;
      if (migratedLast !== rawLastLessonId) {
        saveLastLessonId(migratedLast);
      }
    } else {
      saveLastLessonId(null);
    }
  }

  return {
    progressByLessonId,
    lastLessonId,
    migratedIds: Array.from(
      new Map(migratedIds.map((m) => [`${m.from}->${m.to}`, m])).values()
    ),
    ignoredIds: Array.from(new Set(ignoredIds)),
  };
}
