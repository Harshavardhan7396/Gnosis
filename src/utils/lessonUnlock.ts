import type { Lesson, RoadmapLevel } from '../types/lesson';

export interface LessonUnlockProgress {
  lessonCompleted: boolean;
  skipped?: boolean;
}

export interface LevelUnlockState {
  isLevelUnlocked: boolean;
  isLevelCompleted: boolean;
  isLevelSkipped: boolean;
  isLevelSatisfied: boolean;
  prevLevelNumber: number | null;
  missingLessons: Lesson[];
  blockingPrevMissingLessons: Lesson[];
}

export interface LevelStatusDetail {
  level: RoadmapLevel;
  items: Array<{ lesson: Lesson; globalIndex: number }>;
  existingLessons: Lesson[];
  completedInLevel: number;
  skippedInLevel: number;
  availableInLevel: number;
  totalCardsInLevel: number;
  percent: number;
  isLevelUnlocked: boolean;
  isLevelCompleted: boolean;
  isLevelSkipped: boolean;
  isLevelSatisfied: boolean;
  prevLevelNumber: number | null;
  missingLessons: Lesson[];
  blockingPrevMissingLessons: Lesson[];
  allBlockingLevels: Array<{ level: RoadmapLevel; missingLessons: Lesson[] }>;
}

export function isLessonSatisfied(progress?: LessonUnlockProgress): boolean {
  return Boolean(progress?.lessonCompleted || progress?.skipped);
}

export function getLevelStatusDetails(
  levels: RoadmapLevel[],
  lessons: Lesson[],
  progressByLessonId: Record<string, LessonUnlockProgress>
): LevelStatusDetail[] {
  const details: LevelStatusDetail[] = [];

  for (let idx = 0; idx < levels.length; idx++) {
    const level = levels[idx];
    const items = lessons
      .map((lesson, globalIndex) => ({ lesson, globalIndex }))
      .filter(({ lesson }) => lesson.levelId === level.id);

    const existingLessons = items
      .map(({ lesson }) => lesson)
      .filter((lesson) => !lesson.comingSoon);

    const availableInLevel = existingLessons.length;
    const totalCardsInLevel = items.length;

    const completedInLevel = existingLessons.filter((l) =>
      Boolean(progressByLessonId[l.id]?.lessonCompleted)
    ).length;

    const skippedInLevel = existingLessons.filter(
      (l) => !progressByLessonId[l.id]?.lessonCompleted && Boolean(progressByLessonId[l.id]?.skipped)
    ).length;

    const missingLessons = existingLessons.filter((l) => !isLessonSatisfied(progressByLessonId[l.id]));

    // A level is complete when all lessons that currently exist in it are complete.
    const isLevelCompleted = availableInLevel > 0 && completedInLevel === availableInLevel;
    const isLevelSatisfied = availableInLevel > 0 && missingLessons.length === 0;
    const isLevelSkipped = isLevelSatisfied && !isLevelCompleted;

    const prevDetail = idx > 0 ? details[idx - 1] : null;
    const isLevelUnlocked =
      idx === 0 ? true : Boolean(prevDetail?.isLevelSatisfied || isLevelSatisfied);

    const percent =
      availableInLevel > 0 ? Math.round((completedInLevel / availableInLevel) * 100) : 0;

    const allBlockingLevels = !isLevelUnlocked
      ? details
          .filter((d) => !d.isLevelSatisfied && d.missingLessons.length > 0)
          .map((d) => ({ level: d.level, missingLessons: d.missingLessons }))
      : [];

    details.push({
      level,
      items,
      existingLessons,
      completedInLevel,
      skippedInLevel,
      availableInLevel,
      totalCardsInLevel,
      percent,
      isLevelUnlocked,
      isLevelCompleted,
      isLevelSkipped,
      isLevelSatisfied,
      prevLevelNumber: prevDetail ? prevDetail.level.number : null,
      missingLessons,
      blockingPrevMissingLessons:
        !isLevelUnlocked && prevDetail ? prevDetail.missingLessons : [],
      allBlockingLevels,
    });
  }

  return details;
}

export function getLevelUnlockMap(
  levels: RoadmapLevel[],
  lessons: Lesson[],
  progressByLessonId: Record<string, LessonUnlockProgress>
): Record<string, LevelUnlockState> {
  const details = getLevelStatusDetails(levels, lessons, progressByLessonId);
  const map: Record<string, LevelUnlockState> = {};

  for (const d of details) {
    map[d.level.id] = {
      isLevelUnlocked: d.isLevelUnlocked,
      isLevelCompleted: d.isLevelCompleted,
      isLevelSkipped: d.isLevelSkipped,
      isLevelSatisfied: d.isLevelSatisfied,
      prevLevelNumber: d.prevLevelNumber,
      missingLessons: d.missingLessons,
      blockingPrevMissingLessons: d.blockingPrevMissingLessons,
    };
  }

  return map;
}

export function isLessonUnlocked(
  lesson: Lesson,
  globalIndex: number,
  lessons: Lesson[],
  progressByLessonId: Record<string, LessonUnlockProgress>,
  levelUnlockMap: Record<string, LevelUnlockState>
): boolean {
  if (lesson.comingSoon) return false;

  const levelState = levelUnlockMap[lesson.levelId];
  if (levelState && !levelState.isLevelUnlocked) return false;

  // Skipped lessons remain accessible so learners can complete them later
  if (progressByLessonId[lesson.id]?.skipped) return true;

  if (lesson.unlockWithLevel) return true;

  if (lesson.id === 'issues') {
    return isLessonSatisfied(progressByLessonId['pull-requests']);
  }

  for (let i = globalIndex - 1; i >= 0; i--) {
    const prev = lessons[i];
    if (prev.levelId !== lesson.levelId) {
      return true;
    }
    if (!prev.comingSoon && !prev.unlockWithLevel) {
      return isLessonSatisfied(progressByLessonId[prev.id]);
    }
  }

  return true;
}

export function getLessonLockReason(
  lesson: Lesson,
  _lessonNumber: number,
  levelUnlockMap: Record<string, LevelUnlockState>,
  lessons?: Lesson[]
): string {
  if (lesson.comingSoon) {
    return 'Coming soon — this lesson is not written yet, and it is not needed to unlock the next level.';
  }

  const levelState = levelUnlockMap[lesson.levelId];
  if (levelState && !levelState.isLevelUnlocked && levelState.prevLevelNumber) {
    const missing = levelState.blockingPrevMissingLessons;
    if (missing.length === 1) {
      return `Complete Level ${levelState.prevLevelNumber} to unlock — finish "${missing[0].cardTitle}" first.`;
    }
    if (missing.length > 1) {
      return `Complete Level ${levelState.prevLevelNumber} to unlock (${missing.length} lessons left, starting with "${missing[0].cardTitle}").`;
    }
    return `Complete Level ${levelState.prevLevelNumber} to unlock`;
  }

  if (lesson.id === 'issues') {
    const prLesson = lessons?.find((l) => l.id === 'pull-requests');
    return prLesson
      ? `Complete "${prLesson.cardTitle}" first to unlock this lesson.`
      : 'Complete "What is a Pull Request?" first to unlock this lesson.';
  }

  if (lessons) {
    const globalIndex = lessons.findIndex((l) => l.id === lesson.id);
    for (let i = globalIndex - 1; i >= 0; i--) {
      const prev = lessons[i];
      if (prev.levelId !== lesson.levelId) break;
      if (!prev.comingSoon && !prev.unlockWithLevel) {
        return `Complete "${prev.cardTitle}" first to unlock this lesson.`;
      }
    }
  }

  return 'Complete the previous lesson first to unlock this lesson.';
}
