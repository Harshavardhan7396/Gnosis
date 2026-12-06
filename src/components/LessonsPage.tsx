import { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Lock,
  Clock,
  Calendar,
  Sparkles,
  SkipForward,
  X,
} from 'lucide-react';
import type { Lesson, RoadmapLevel } from '../types/lesson';
import type { StreakState } from '../utils/streak';
import type { DueLessonReview } from '../utils/spacedReview';
import {
  getLessonLockReason,
  getLevelStatusDetails,
  getLevelUnlockMap,
  isLessonUnlocked,
} from '../utils/lessonUnlock';
import { QuickReviewCard } from './QuickReviewCard';

export interface LessonProgressSummary {
  completedStepIds: string[];
  selectedAnswers: Record<string, string>;
  quizScore: number;
  quizTotal: number;
  lessonCompleted: boolean;
  skipped?: boolean;
}

interface LessonsPageProps {
  levels: RoadmapLevel[];
  lessons: Lesson[];
  progressByLessonId: Record<string, LessonProgressSummary>;
  continueLessonIndex: number;
  hasAnyProgress: boolean;
  streakState: StreakState;
  dueReviews?: DueLessonReview[];
  onCompleteReview?: (lessonId: string, allCorrect: boolean) => void;
  onSnoozeReview?: (lessonId: string) => void;
  onRevisitSection?: (lessonIndex: number, targetId: string) => void;
  onSelectLesson: (index: number) => void;
  onSkipLevel?: (levelId: string) => void;
  onOpenSandbox?: () => void;
  onOpenFinishScreen?: () => void;
}

export function LessonsPage({
  levels,
  lessons,
  progressByLessonId,
  continueLessonIndex,
  hasAnyProgress,
  streakState,
  dueReviews = [],
  onCompleteReview,
  onSnoozeReview,
  onRevisitSection,
  onSelectLesson,
  onSkipLevel,
  onOpenSandbox,
  onOpenFinishScreen,
}: LessonsPageProps) {
  const [expandedLockedId, setExpandedLockedId] = useState<string | null>(null);
  const [pendingSkipLevel, setPendingSkipLevel] = useState<{
    level: RoadmapLevel;
    nextLevel: RoadmapLevel | null;
  } | null>(null);

  useEffect(() => {
    if (!pendingSkipLevel) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPendingSkipLevel(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pendingSkipLevel]);

  const playableLessons = lessons.filter((lesson) => !lesson.comingSoon);
  const completedCount = playableLessons.filter(
    (lesson) => progressByLessonId[lesson.id]?.lessonCompleted
  ).length;
  const availableTotal = playableLessons.length;
  const progressPercent =
    availableTotal > 0 ? Math.round((completedCount / availableTotal) * 100) : 0;

  const firstUnfinishedIndex = lessons.findIndex(
    (lesson) =>
      !lesson.comingSoon &&
      !progressByLessonId[lesson.id]?.lessonCompleted &&
      !progressByLessonId[lesson.id]?.skipped
  );
  const levelUnlockMap = getLevelUnlockMap(levels, lessons, progressByLessonId);
  const levelSections = getLevelStatusDetails(levels, lessons, progressByLessonId);

  const continueLesson = lessons[continueLessonIndex] ?? playableLessons[0] ?? lessons[0];
  const continuePlayableNumber = Math.max(
    1,
    playableLessons.findIndex((l) => l.id === continueLesson?.id) + 1
  );

  const completedLevelsCount = levelSections.filter((s) => s.isLevelCompleted).length;

  const toggleLockedCardInfo = (lessonId: string) => {
    setExpandedLockedId((prev) => (prev === lessonId ? null : lessonId));
  };

  return (
    <div className="w-full py-6 sm:py-12">
      {/* Home Page Hero */}
      <section className="w-full pb-10 sm:pb-16 pt-2 border-b border-outline-variant/30">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-end">
          <div className="lg:col-span-7 min-w-0">
            <div className="text-[11px] font-semibold tracking-[0.12em] text-primary uppercase mb-4">
              GitStart · 5-Level Learning Roadmap
            </div>
            <h1 className="text-[32px] leading-[1.15] sm:text-[46px] lg:text-[56px] lg:leading-[1.12] font-normal text-on-surface tracking-[-0.02em] mb-5 sm:mb-6 [text-wrap:balance]">
              Learn GitHub <span className="font-medium text-primary">from zero</span>
            </h1>
            <p className="text-[15px] sm:text-[17px] leading-[1.7] text-on-surface-variant max-w-[60ch] mb-7 sm:mb-8">
              A calm, step-by-step roadmap built for complete beginners. Start with the basics in
              your browser, then grow into collaboration, every repository tab, extras, and Git on
              your computer.
            </p>

            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 sm:gap-5">
              {hasAnyProgress ? (
                <>
                  <button
                    type="button"
                    onClick={() => onSelectLesson(continueLessonIndex)}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 sm:px-6 py-3.5 rounded-lg bg-primary-container text-on-primary text-[15px] font-medium shadow-sm hover:bg-primary transition-colors text-center sm:whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Continue where you left off</span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectLesson(0)}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-lg bg-surface-container-lowest border border-outline-variant/50 text-on-surface text-[14px] font-medium hover:bg-surface-container-low transition-colors text-center sm:whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>Start Lesson 1</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => onSelectLesson(0)}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-lg bg-primary-container text-on-primary text-[15px] font-medium shadow-sm hover:bg-primary transition-colors text-center sm:whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Start Lesson 1</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              )}

              <div className="flex flex-wrap items-center gap-4 pt-1 sm:pt-0">
                <a
                  href="#start-here"
                  onClick={(e) => {
                    e.preventDefault();
                    document.getElementById('start-here')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="inline-flex items-center gap-2 text-sm text-on-surface-variant hover:text-on-surface transition-colors"
                >
                  <span>Explore all {levels.length} levels</span>
                </a>

                {onOpenSandbox && (
                  <button
                    type="button"
                    onClick={onOpenSandbox}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline transition-colors cursor-pointer"
                  >
                    <span>Open Practice Sandbox</span>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Calm Home Progress Summary Card */}
          <div className="lg:col-span-5 min-w-0">
            <div className="rounded-xl bg-surface-container-lowest border border-outline-variant/45 p-4 sm:p-6 shadow-[0_4px_20px_-2px_rgba(28,25,23,0.04)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-on-surface-variant">
                  Your Roadmap Progress
                </span>
                <span className="text-xs font-medium text-on-surface tabular-nums">
                  {completedCount} of {availableTotal} lessons done
                </span>
              </div>

              <div
                className="w-full h-2 rounded-full bg-surface-container-high overflow-hidden"
                role="progressbar"
                aria-valuenow={progressPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Course completion progress"
              >
                <div
                  className="h-full bg-secondary transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-on-surface-variant">
                <span className="min-w-0 break-words">
                  {completedLevelsCount === levels.length && levels.length > 0
                    ? 'All 5 levels complete · You finished GitStart'
                    : completedCount === availableTotal && availableTotal > 0
                      ? `Level ${completedLevelsCount} completed · Ready for what’s next`
                      : hasAnyProgress && continueLesson
                        ? `Up next: Lesson ${continuePlayableNumber} · ${continueLesson.cardTitle}`
                        : 'Begin with Level 1 · Lesson 1 whenever you are ready'}
                </span>

                {/* Subtle, non-shaming daily streak */}
                <span className="inline-flex items-center gap-1.5 text-xs text-on-surface-variant shrink-0">
                  <Calendar className="w-3.5 h-3.5 text-secondary shrink-0" />
                  {streakState.streakDays >= 1 ? (
                    <span className="tabular-nums text-on-surface font-medium">
                      {streakState.streakDays}-day streak
                    </span>
                  ) : (
                    <span>Steady, unhurried pace</span>
                  )}
                </span>
              </div>

              {completedLevelsCount === levels.length &&
                levels.length > 0 &&
                onOpenFinishScreen && (
                  <div className="pt-2 border-t border-outline-variant/25">
                    <button
                      type="button"
                      onClick={onOpenFinishScreen}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-secondary-container/35 border border-secondary/35 text-on-secondary-container text-xs font-medium hover:bg-secondary-container/55 transition-colors cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-secondary shrink-0" />
                      <span>You finished GitStart — view summary</span>
                      <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  </div>
                )}
            </div>
          </div>
        </div>
      </section>

      {dueReviews.length > 0 && onCompleteReview && onSnoozeReview && onRevisitSection && (
        <QuickReviewCard
          dueReviews={dueReviews}
          onCompleteReview={onCompleteReview}
          onSnoozeReview={onSnoozeReview}
          onRevisitSection={onRevisitSection}
        />
      )}

      {/* 5-Level Roadmap Overview & Sections */}
      <section id="start-here" className="w-full pt-10 sm:pt-14 scroll-mt-24">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <span className="text-xs tracking-[0.12em] text-primary font-semibold uppercase mb-2 block">
              Start here · Roadmap
            </span>
            <h2 className="text-[26px] sm:text-[34px] leading-[1.22] font-normal text-on-surface tracking-[-0.015em]">
              5 levels from beginner to confident
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-on-surface-variant tabular-nums">
            <span>
              {completedLevelsCount} of {levels.length} levels completed
            </span>
            <span aria-hidden="true">·</span>
            <span>Complete each level to unlock the next</span>
          </div>
        </div>

        {/* Compact 5-Level Quick Jump Grid */}
        <nav
          aria-label="Roadmap levels"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 mb-10 sm:mb-12"
        >
          {levelSections.map((detail, levelIdx) => {
            const {
              level,
              completedInLevel,
              availableInLevel,
              isLevelUnlocked,
              isLevelCompleted,
              isLevelSkipped,
            } = detail;
            const nextLevel = levelIdx + 1 < levels.length ? levels[levelIdx + 1] : null;

            return (
              <div
                key={level.id}
                className={`rounded-xl border px-4 py-3.5 transition-colors flex flex-col justify-between gap-2.5 ${
                  isLevelCompleted
                    ? 'bg-surface-container-lowest border-secondary/40 hover:border-secondary/65'
                    : isLevelSkipped
                      ? 'bg-surface-container-lowest border-outline-variant/55 hover:border-primary/45'
                      : isLevelUnlocked
                        ? 'bg-surface-container-lowest border-primary/40 hover:border-primary/70'
                        : 'bg-surface-container-low/50 border-outline-variant/35 hover:border-outline-variant/60'
                }`}
              >
                <a
                  href={`#${level.id}`}
                  onClick={(e) => {
                    e.preventDefault();
                    document.getElementById(level.id)?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className="block space-y-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                    <span
                      className={
                        isLevelUnlocked ? 'text-primary font-semibold' : 'text-on-surface-variant'
                      }
                    >
                      Level {level.number}
                    </span>
                    {isLevelCompleted ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-secondary shrink-0" />
                    ) : isLevelSkipped ? (
                      <span className="text-[10px] font-sans font-medium px-1.5 py-0.5 rounded bg-surface-container-low border border-outline-variant/45 text-on-surface-variant">
                        Skipped
                      </span>
                    ) : !isLevelUnlocked ? (
                      <Lock className="w-3 h-3 text-on-surface-variant/75 shrink-0" />
                    ) : (
                      <span className="text-on-surface-variant tabular-nums">
                        {completedInLevel}/{availableInLevel}
                      </span>
                    )}
                  </div>
                  <span className="block text-sm font-medium text-on-surface leading-snug">
                    {level.title}
                  </span>
                </a>

                {!isLevelUnlocked && onSkipLevel && (
                  <button
                    type="button"
                    onClick={() => setPendingSkipLevel({ level, nextLevel })}
                    className="w-full text-left inline-flex items-center gap-1.5 text-[11px] font-medium text-primary hover:underline pt-1.5 border-t border-outline-variant/25 cursor-pointer"
                  >
                    <SkipForward className="w-3 h-3 shrink-0" />
                    <span>I already know this level</span>
                  </button>
                )}
              </div>
            );
          })}
        </nav>

        {/* Individual Level Sections */}
        <div className="space-y-12 sm:space-y-16">
          {levelSections.map((detail, levelIdx) => {
            const {
              level,
              items,
              completedInLevel,
              skippedInLevel,
              availableInLevel,
              percent,
              isLevelUnlocked,
              isLevelCompleted,
              isLevelSkipped,
              prevLevelNumber,
            } = detail;
            const nextLevel = levelIdx + 1 < levels.length ? levels[levelIdx + 1] : null;
            const gridColsClass =
              items.length >= 9
                ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                : 'grid-cols-1 md:grid-cols-2';

            return (
              <section
                key={level.id}
                id={level.id}
                aria-labelledby={`${level.id}-title`}
                className="pt-8 sm:pt-10 border-t border-outline-variant/35 scroll-mt-24"
              >
                {/* Level Header: Title + "What you will be able to do" + Progress Bar */}
                <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 sm:gap-6 mb-7 sm:mb-8">
                  <div className="max-w-2xl space-y-2.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-xs font-semibold tracking-[0.1em] uppercase text-primary">
                        Level {level.number}
                      </span>
                      <span className="text-outline-variant" aria-hidden="true">
                        ·
                      </span>
                      {isLevelCompleted ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-secondary">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Completed</span>
                        </span>
                      ) : isLevelSkipped ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded bg-surface-container-low border border-outline-variant/45 text-on-surface">
                          <SkipForward className="w-3.5 h-3.5 shrink-0 text-on-surface-variant" />
                          <span>Skipped · completable anytime</span>
                        </span>
                      ) : isLevelUnlocked ? (
                        <span className="text-xs font-medium text-primary">Unlocked</span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs text-on-surface-variant">
                          <Lock className="w-3.5 h-3.5 shrink-0" />
                          <span>Complete Level {prevLevelNumber} to unlock</span>
                        </span>
                      )}
                    </div>

                    <h3
                      id={`${level.id}-title`}
                      className="text-[24px] sm:text-[32px] leading-[1.2] font-normal text-on-surface tracking-[-0.015em] break-words"
                    >
                      {level.title}
                    </h3>

                    <p className="text-sm sm:text-[15px] text-on-surface-variant leading-relaxed">
                      <span className="font-medium text-on-surface">
                        What you will be able to do:{' '}
                      </span>
                      {level.ability}
                    </p>

                    {!isLevelUnlocked && onSkipLevel && (
                      <div className="pt-1.5">
                        <button
                          type="button"
                          onClick={() => setPendingSkipLevel({ level, nextLevel })}
                          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant/50 text-xs sm:text-sm font-medium text-on-surface hover:border-primary/50 hover:text-primary transition-colors cursor-pointer"
                        >
                          <SkipForward className="w-3.5 h-3.5 shrink-0" />
                          <span>I already know this level</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Level Progress Bar */}
                  <div className="w-full lg:w-72 shrink-0 rounded-xl bg-surface-container-lowest border border-outline-variant/40 px-4 py-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="text-on-surface-variant">Level {level.number} progress</span>
                      <span className="font-mono font-medium text-on-surface tabular-nums">
                        {completedInLevel} / {availableInLevel}
                        {skippedInLevel > 0 ? ` (${skippedInLevel} skipped)` : ''}
                      </span>
                    </div>
                    <div
                      className="w-full h-1.5 rounded-full bg-surface-container-high overflow-hidden"
                      role="progressbar"
                      aria-valuenow={percent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`Level ${level.number} (${level.title}) progress`}
                    >
                      <div
                        className="h-full bg-secondary transition-all duration-300"
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Level Lesson Cards */}
                <div className={`grid ${gridColsClass} gap-4 sm:gap-5 lg:gap-6`}>
                  {items.map(({ lesson, globalIndex }, posInLevel) => {
                    const playableIndex = playableLessons.findIndex((l) => l.id === lesson.id);
                    const lessonNumber = (playableIndex >= 0 ? playableIndex : globalIndex) + 1;
                    const lessonNum = String(lessonNumber).padStart(2, '0');
                    const isLockInfoExpanded = expandedLockedId === lesson.id;

                    // Coming soon card
                    if (lesson.comingSoon) {
                      const comingSoonReason =
                        'Coming soon — this lesson is not written yet, and it is not needed to unlock the next level.';
                      return (
                        <article
                          key={lesson.id}
                          onClick={() => toggleLockedCardInfo(lesson.id)}
                          className={`rounded-xl border p-5 sm:p-6 flex flex-col justify-between transition-colors cursor-pointer ${
                            isLevelUnlocked
                              ? 'bg-surface-container-lowest/80 border-outline-variant/45'
                              : 'bg-surface-container-low/50 border-outline-variant/30 opacity-85'
                          }`}
                        >
                          <div>
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
                              <span className="font-mono text-xs font-semibold tabular-nums text-on-surface-variant/80">
                                {level.number}.{posInLevel + 1}
                              </span>

                              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-md border border-outline-variant/40 bg-surface-container-low text-on-surface-variant shrink-0">
                                <Sparkles className="w-3 h-3 text-primary/75 shrink-0" />
                                <span>Coming soon</span>
                              </span>
                            </div>

                            <h4 className="text-[18px] sm:text-[19px] leading-[1.3] font-medium text-on-surface mb-2">
                              {lesson.cardTitle}
                            </h4>
                            <p className="text-sm text-on-surface-variant leading-relaxed">
                              {lesson.cardDescription}
                            </p>
                          </div>

                          <div className="pt-4 mt-5 border-t border-outline-variant/25 space-y-2.5 text-xs text-on-surface-variant">
                            <button
                              type="button"
                              aria-expanded={isLockInfoExpanded}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleLockedCardInfo(lesson.id);
                              }}
                              className="w-full text-left inline-flex items-center gap-1.5 font-medium cursor-pointer"
                            >
                              {isLevelUnlocked ? (
                                <>
                                  <Clock className="w-3.5 h-3.5 shrink-0 text-primary/90" />
                                  <span className="text-primary/90">Lesson content coming soon</span>
                                </>
                              ) : (
                                <>
                                  <Lock className="w-3.5 h-3.5 shrink-0 opacity-80" />
                                  <span>Complete Level {prevLevelNumber} to unlock</span>
                                </>
                              )}
                            </button>

                            {isLockInfoExpanded && (
                              <div
                                role="status"
                                aria-live="polite"
                                className="rounded-lg bg-surface-container-low border border-outline-variant/45 px-3 py-2 text-xs text-on-surface-variant leading-relaxed"
                              >
                                {comingSoonReason}
                              </div>
                            )}
                          </div>
                        </article>
                      );
                    }

                    // Full interactive lesson card
                    const progress = progressByLessonId[lesson.id];
                    const isCompleted = Boolean(progress?.lessonCompleted);
                    const isSkipped = !isCompleted && Boolean(progress?.skipped);
                    const isUnlocked = isLessonUnlocked(
                      lesson,
                      globalIndex,
                      lessons,
                      progressByLessonId,
                      levelUnlockMap
                    );
                    const lockReason = getLessonLockReason(
                      lesson,
                      lessonNumber,
                      levelUnlockMap,
                      lessons
                    );
                    const isNextUp = isLevelUnlocked && globalIndex === firstUnfinishedIndex;
                    const totalSteps = lesson.progressSteps?.length ?? 0;
                    const completedStepsCount = progress?.completedStepIds.length ?? 0;
                    const quizTotal =
                      progress?.quizTotal ||
                      (lesson.quizzes?.length ?? (lesson.quiz ? 1 : 0));
                    const answeredQuizCount = Object.keys(progress?.selectedAnswers ?? {}).length;

                    return (
                      <article
                        key={lesson.id}
                        onClick={!isUnlocked ? () => toggleLockedCardInfo(lesson.id) : undefined}
                        className={`rounded-xl border p-5 sm:p-7 flex flex-col justify-between transition-colors min-w-0 ${
                          isUnlocked
                            ? 'bg-surface-container-lowest border-outline-variant/45 shadow-[0_4px_20px_-2px_rgba(28,25,23,0.04)] hover:border-outline-variant'
                            : 'bg-surface-container-low/55 border-outline-variant/35 opacity-90 cursor-pointer hover:border-outline-variant/60'
                        }`}
                      >
                        <div className="min-w-0">
                          {/* Card Top Meta */}
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                            <div className="flex items-center gap-2 text-xs text-on-surface-variant">
                              <span
                                className={`font-mono font-semibold tabular-nums ${
                                  isUnlocked ? 'text-primary' : 'text-on-surface-variant/70'
                                }`}
                              >
                                {lessonNum}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                                <Clock className="w-3.5 h-3.5 opacity-70" />
                                <span>{lesson.readTime}</span>
                              </span>
                            </div>

                            {isCompleted ? (
                              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-secondary whitespace-nowrap shrink-0">
                                <CheckCircle2 className="w-4 h-4 shrink-0" />
                                <span>Completed</span>
                              </span>
                            ) : isSkipped ? (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded bg-surface-container-low border border-outline-variant/45 text-on-surface whitespace-nowrap shrink-0">
                                <SkipForward className="w-3 h-3 shrink-0 text-on-surface-variant" />
                                <span>Skipped</span>
                              </span>
                            ) : isUnlocked ? (
                              <span className="text-xs font-medium text-primary whitespace-nowrap shrink-0">
                                Unlocked
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-xs text-on-surface-variant/85 whitespace-nowrap shrink-0">
                                <Lock className="w-3.5 h-3.5 shrink-0" />
                                <span>Locked</span>
                              </span>
                            )}
                          </div>

                          {/* Card Title & One-line Description */}
                          <h4 className="text-[19px] sm:text-[22px] leading-[1.3] font-medium text-on-surface mb-2 break-words">
                            {lesson.cardTitle}
                          </h4>
                          <p className="text-sm text-on-surface-variant leading-relaxed mb-5 break-words">
                            {lesson.cardDescription}
                          </p>

                          {/* Saved Steps & Quiz Score Mini-Row */}
                          {(completedStepsCount > 0 || answeredQuizCount > 0 || isCompleted) && (
                            <div className="flex flex-wrap items-center gap-3 mb-5 text-[11px] font-mono text-on-surface-variant tabular-nums">
                              <span>
                                Steps: {Math.min(totalSteps, completedStepsCount)}/{totalSteps}
                              </span>
                              {quizTotal > 0 && (answeredQuizCount > 0 || isCompleted) && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    Quiz: {progress?.quizScore ?? 0}/{quizTotal}
                                  </span>
                                </>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Action Footer */}
                        <div className="pt-4 border-t border-outline-variant/30">
                          {isUnlocked ? (
                            <button
                              type="button"
                              onClick={() => onSelectLesson(globalIndex)}
                              className={`w-full inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 rounded-lg text-sm font-medium transition-colors text-center sm:whitespace-nowrap cursor-pointer ${
                                isNextUp
                                  ? 'bg-primary-container text-on-primary hover:bg-primary'
                                  : 'bg-surface-container-low border border-outline-variant/45 text-on-surface hover:bg-surface-container'
                              }`}
                            >
                              <span>
                                {isCompleted
                                  ? `Review Lesson ${lessonNumber}`
                                  : isSkipped
                                    ? `Complete skipped Lesson ${lessonNumber}`
                                    : `Start Lesson ${lessonNumber}`}
                              </span>
                              <ArrowRight className="w-4 h-4 shrink-0" />
                            </button>
                          ) : (
                            <div className="space-y-2.5">
                              <button
                                type="button"
                                aria-disabled="true"
                                aria-expanded={isLockInfoExpanded}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleLockedCardInfo(lesson.id);
                                }}
                                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-surface-container-high/60 border border-outline-variant/35 text-xs font-medium text-on-surface-variant hover:border-outline-variant/70 transition-colors cursor-pointer text-center leading-snug"
                              >
                                <Lock className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {isLockInfoExpanded
                                    ? 'Hide why this is locked'
                                    : 'Locked — tap to see why'}
                                </span>
                              </button>

                              {isLockInfoExpanded && (
                                <div
                                  role="status"
                                  aria-live="polite"
                                  onClick={(e) => e.stopPropagation()}
                                  className="rounded-lg bg-surface-container-lowest border border-outline-variant/45 px-3.5 py-2.5 text-xs leading-relaxed space-y-1.5"
                                >
                                  <p className="font-medium text-on-surface">
                                    Why this lesson is locked
                                  </p>
                                  <p className="text-on-surface-variant">{lockReason}</p>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </section>

      {/* Confirmation modal for "I already know this level" */}
      {pendingSkipLevel && onSkipLevel && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
          onClick={() => setPendingSkipLevel(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="skip-level-dialog-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-surface-container-lowest border border-outline-variant/50 shadow-xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-primary block">
                  Skip Level {pendingSkipLevel.level.number}
                </span>
                <h3
                  id="skip-level-dialog-title"
                  className="text-lg sm:text-xl font-medium text-on-surface"
                >
                  Skip Level {pendingSkipLevel.level.number}: {pendingSkipLevel.level.title}?
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setPendingSkipLevel(null)}
                aria-label="Close confirmation"
                className="p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-on-surface-variant leading-relaxed">
              This will mark the lessons in{' '}
              <strong className="font-medium text-on-surface">
                Level {pendingSkipLevel.level.number} ({pendingSkipLevel.level.title})
              </strong>{' '}
              as <strong className="font-medium text-on-surface">Skipped</strong>
              {pendingSkipLevel.nextLevel
                ? ` and unlock Level ${pendingSkipLevel.nextLevel.number} (${pendingSkipLevel.nextLevel.title})`
                : ''}
              . You can still open and complete any skipped lesson later.
            </p>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setPendingSkipLevel(null)}
                className="w-full sm:w-auto px-4 py-2.5 rounded-lg border border-outline-variant/50 bg-surface-container-low text-sm font-medium text-on-surface hover:bg-surface-container transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetLevelId = pendingSkipLevel.level.id;
                  setPendingSkipLevel(null);
                  onSkipLevel(targetLevelId);
                }}
                className="w-full sm:w-auto px-4 py-2.5 rounded-lg bg-primary text-on-primary text-sm font-medium hover:bg-primary-container transition-colors cursor-pointer"
              >
                Yes, skip this level
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
