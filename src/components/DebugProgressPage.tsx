import { useMemo, useState } from 'react';
import { ArrowLeft, Check, Copy, Lock, Unlock, AlertTriangle } from 'lucide-react';
import type { Lesson, RoadmapLevel } from '../types/lesson';
import { getLevelStatusDetails } from '../utils/lessonUnlock';
import type { SavedLessonProgress } from '../utils/progressStorage';

interface DebugProgressPageProps {
  levels: RoadmapLevel[];
  lessons: Lesson[];
  progressByLessonId: Record<string, SavedLessonProgress>;
  storageBlocked: boolean;
  migratedIds: Array<{ from: string; to: string }>;
  ignoredIds: string[];
  onBackToApp: () => void;
}

export function DebugProgressPage({
  levels,
  lessons,
  progressByLessonId,
  storageBlocked,
  migratedIds,
  ignoredIds,
  onBackToApp,
}: DebugProgressPageProps) {
  const [copied, setCopied] = useState(false);

  const levelDetails = useMemo(
    () => getLevelStatusDetails(levels, lessons, progressByLessonId),
    [levels, lessons, progressByLessonId]
  );

  const completedLessonIds = useMemo(
    () =>
      lessons
        .filter((l) => !l.comingSoon && Boolean(progressByLessonId[l.id]?.lessonCompleted))
        .map((l) => l.id),
    [lessons, progressByLessonId]
  );

  const skippedLessonIds = useMemo(
    () =>
      lessons
        .filter(
          (l) =>
            !l.comingSoon &&
            !progressByLessonId[l.id]?.lessonCompleted &&
            Boolean(progressByLessonId[l.id]?.skipped)
        )
        .map((l) => l.id),
    [lessons, progressByLessonId]
  );

  const lockedLevels = useMemo(
    () => levelDetails.filter((d) => !d.isLevelUnlocked),
    [levelDetails]
  );

  const reportText = useMemo(() => {
    const lines: string[] = [];
    lines.push('GitStart Progress Report');
    lines.push(`Generated: ${new Date().toISOString()}`);
    lines.push(`Storage: ${storageBlocked ? 'BLOCKED (not persisting)' : 'Writable'}`);
    lines.push('');
    lines.push(`Completed lesson IDs (${completedLessonIds.length}):`);
    lines.push(completedLessonIds.length > 0 ? completedLessonIds.join(', ') : '(none)');

    if (skippedLessonIds.length > 0) {
      lines.push('');
      lines.push(`Skipped lesson IDs (${skippedLessonIds.length}):`);
      lines.push(skippedLessonIds.join(', '));
    }

    if (migratedIds.length > 0) {
      lines.push('');
      lines.push('Migrated old lesson IDs:');
      for (const m of migratedIds) {
        lines.push(`- ${m.from} -> ${m.to}`);
      }
    }

    if (ignoredIds.length > 0) {
      lines.push('');
      lines.push(`Ignored unknown lesson IDs: ${ignoredIds.join(', ')}`);
    }

    lines.push('');
    lines.push('Locked levels & exact missing lessons:');
    if (lockedLevels.length === 0) {
      lines.push('(all levels unlocked)');
    } else {
      for (const locked of lockedLevels) {
        const directMissing = locked.blockingPrevMissingLessons;
        const missingList =
          directMissing.length > 0
            ? directMissing.map((l) => `${l.cardTitle} (${l.id})`).join('; ')
            : 'None in direct previous level';
        lines.push(
          `- Level ${locked.level.number} (${locked.level.title}) — blocked by Level ${locked.prevLevelNumber} missing: ${missingList}`
        );
        for (const blocker of locked.allBlockingLevels) {
          if (blocker.level.number === locked.prevLevelNumber) continue;
          lines.push(
            `  Also missing in Level ${blocker.level.number}: ${blocker.missingLessons
              .map((l) => `${l.cardTitle} (${l.id})`)
              .join('; ')}`
          );
        }
      }
    }

    lines.push('');
    lines.push('Levels & lessons breakdown:');
    for (const d of levelDetails) {
      const statusLabel = d.isLevelCompleted
        ? 'Completed'
        : d.isLevelSkipped
          ? 'Skipped'
          : d.isLevelUnlocked
            ? 'Unlocked'
            : 'Locked';
      lines.push(
        `\nLevel ${d.level.number}: ${d.level.title} [${statusLabel}] (${d.completedInLevel}/${d.availableInLevel} completed${d.skippedInLevel > 0 ? `, ${d.skippedInLevel} skipped` : ''})`
      );
      for (const { lesson } of d.items) {
        const p = progressByLessonId[lesson.id];
        const mark = lesson.comingSoon
          ? '[coming soon]'
          : p?.lessonCompleted
            ? '[✓]'
            : p?.skipped
              ? '[skipped]'
              : '[✗]';
        lines.push(`  ${mark} ${lesson.cardTitle} (${lesson.id})`);
      }
    }

    return lines.join('\n');
  }, [
    storageBlocked,
    completedLessonIds,
    skippedLessonIds,
    migratedIds,
    ignoredIds,
    lockedLevels,
    levelDetails,
    progressByLessonId,
  ]);

  const handleCopyReport = async () => {
    let ok = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(reportText);
        ok = true;
      }
    } catch {
      ok = false;
    }

    if (!ok) {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = reportText;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        ok = document.execCommand('copy');
        document.body.removeChild(textarea);
      } catch {
        ok = false;
      }
    }

    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="w-full py-6 sm:py-10 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToApp}
          className="inline-flex items-center gap-2 text-xs font-medium text-on-surface-variant hover:text-on-surface transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to lessons</span>
        </button>

        <button
          type="button"
          onClick={handleCopyReport}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-on-primary text-xs sm:text-sm font-medium hover:bg-primary-container transition-colors cursor-pointer"
        >
          {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          <span>{copied ? 'Copied report' : 'Copy report'}</span>
        </button>
      </div>

      <section className="rounded-xl bg-surface-container-lowest border border-outline-variant/45 p-5 sm:p-7 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-[11px] font-mono font-semibold uppercase tracking-[0.12em] text-primary block mb-1">
              /debug-progress
            </span>
            <h1 className="text-2xl sm:text-3xl font-normal text-on-surface">
              Level Locking &amp; Progress Debug
            </h1>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium border ${
              storageBlocked
                ? 'bg-primary-fixed/30 border-primary/40 text-primary'
                : 'bg-secondary-container/30 border-secondary/35 text-on-secondary-container'
            }`}
          >
            {storageBlocked ? (
              <>
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>localStorage blocked</span>
              </>
            ) : (
              <>
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>localStorage writable</span>
              </>
            )}
          </span>
        </div>

        {/* Completed & Skipped Lesson IDs */}
        <div className="pt-3 border-t border-outline-variant/30 space-y-3">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-[0.1em] text-on-surface-variant mb-2">
              Completed lesson IDs ({completedLessonIds.length})
            </h2>
            {completedLessonIds.length === 0 ? (
              <p className="text-sm text-on-surface-variant font-mono">None completed yet</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {completedLessonIds.map((id) => (
                  <code
                    key={id}
                    className="px-2.5 py-1 rounded-md bg-secondary-container/25 border border-secondary/30 text-xs font-mono text-on-surface"
                  >
                    {id}
                  </code>
                ))}
              </div>
            )}
          </div>

          {skippedLessonIds.length > 0 && (
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-[0.1em] text-on-surface-variant mb-2">
                Skipped lesson IDs ({skippedLessonIds.length})
              </h2>
              <div className="flex flex-wrap gap-2">
                {skippedLessonIds.map((id) => (
                  <code
                    key={id}
                    className="px-2.5 py-1 rounded-md bg-surface-container-low border border-outline-variant/45 text-xs font-mono text-on-surface-variant"
                  >
                    {id}
                  </code>
                ))}
              </div>
            </div>
          )}

          {(migratedIds.length > 0 || ignoredIds.length > 0) && (
            <div className="rounded-lg bg-surface-container-low/60 border border-outline-variant/35 p-3 text-xs text-on-surface-variant space-y-1">
              {migratedIds.length > 0 && (
                <p>
                  Migrated IDs:{' '}
                  <span className="font-mono">
                    {migratedIds.map((m) => `${m.from} -> ${m.to}`).join(', ')}
                  </span>
                </p>
              )}
              {ignoredIds.length > 0 && (
                <p>
                  Ignored unknown IDs: <span className="font-mono">{ignoredIds.join(', ')}</span>
                </p>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Locked levels & exact missing lessons */}
      <section className="rounded-xl bg-surface-container-lowest border border-outline-variant/45 p-5 sm:p-7 space-y-4">
        <h2 className="text-lg font-medium text-on-surface">
          Missing lessons for each locked level
        </h2>

        {lockedLevels.length === 0 ? (
          <p className="text-sm text-secondary font-medium">
            All {levels.length} levels are unlocked.
          </p>
        ) : (
          <div className="space-y-4">
            {lockedLevels.map((locked) => (
              <div
                key={locked.level.id}
                className="rounded-lg border border-outline-variant/40 bg-surface-container-low/45 p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-medium text-on-surface">
                    <Lock className="w-4 h-4 text-on-surface-variant shrink-0" />
                    <span>
                      Level {locked.level.number}: {locked.level.title}
                    </span>
                  </div>
                  <span className="text-xs text-on-surface-variant">
                    Requires Level {locked.prevLevelNumber}
                  </span>
                </div>

                {locked.blockingPrevMissingLessons.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-primary">
                      Missing from Level {locked.prevLevelNumber}:
                    </p>
                    <ul className="space-y-1 pl-1">
                      {locked.blockingPrevMissingLessons.map((lesson) => (
                        <li
                          key={lesson.id}
                          className="text-xs sm:text-[13px] text-on-surface flex flex-wrap items-center gap-2"
                        >
                          <span className="text-primary font-mono font-bold">✗</span>
                          <span>{lesson.cardTitle}</span>
                          <code className="text-[11px] font-mono text-on-surface-variant bg-surface-container-lowest px-1.5 py-0.5 rounded border border-outline-variant/35">
                            {lesson.id}
                          </code>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {locked.allBlockingLevels
                  .filter((b) => b.level.number !== locked.prevLevelNumber)
                  .map((b) => (
                    <div key={b.level.id} className="space-y-1 pt-1 border-t border-outline-variant/25">
                      <p className="text-xs font-medium text-on-surface-variant">
                        Also missing in earlier Level {b.level.number} ({b.level.title}):
                      </p>
                      <ul className="space-y-1 pl-1">
                        {b.missingLessons.map((lesson) => (
                          <li
                            key={lesson.id}
                            className="text-xs text-on-surface-variant flex flex-wrap items-center gap-2"
                          >
                            <span className="font-mono">✗</span>
                            <span>{lesson.cardTitle}</span>
                            <code className="text-[11px] font-mono">{lesson.id}</code>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Per-level breakdown with tick or cross */}
      <section className="space-y-4">
        <h2 className="text-lg font-medium text-on-surface">
          All levels &amp; lessons
        </h2>

        <div className="space-y-4">
          {levelDetails.map((d) => (
            <div
              key={d.level.id}
              className="rounded-xl bg-surface-container-lowest border border-outline-variant/45 p-5 sm:p-6 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-outline-variant/25">
                <div className="flex items-center gap-2.5">
                  {d.isLevelUnlocked ? (
                    <Unlock className="w-4 h-4 text-secondary shrink-0" />
                  ) : (
                    <Lock className="w-4 h-4 text-on-surface-variant shrink-0" />
                  )}
                  <h3 className="text-base font-medium text-on-surface">
                    Level {d.level.number}: {d.level.title}
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono text-on-surface-variant tabular-nums">
                    {d.completedInLevel}/{d.availableInLevel} completed
                    {d.skippedInLevel > 0 ? ` · ${d.skippedInLevel} skipped` : ''}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded font-medium ${
                      d.isLevelCompleted
                        ? 'bg-secondary-container/35 text-on-secondary-container'
                        : d.isLevelSkipped
                          ? 'bg-surface-container-low border border-outline-variant/45 text-on-surface'
                          : d.isLevelUnlocked
                            ? 'bg-primary-fixed/30 text-primary'
                            : 'bg-surface-container-low text-on-surface-variant'
                    }`}
                  >
                    {d.isLevelCompleted
                      ? 'Completed'
                      : d.isLevelSkipped
                        ? 'Skipped'
                        : d.isLevelUnlocked
                          ? 'Unlocked'
                          : 'Locked'}
                  </span>
                </div>
              </div>

              <ul className="divide-y divide-outline-variant/20">
                {d.items.map(({ lesson }) => {
                  const p = progressByLessonId[lesson.id];
                  const isCompleted = !lesson.comingSoon && Boolean(p?.lessonCompleted);
                  const isSkipped =
                    !lesson.comingSoon && !isCompleted && Boolean(p?.skipped);

                  return (
                    <li
                      key={lesson.id}
                      className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {lesson.comingSoon ? (
                          <span
                            className="w-6 text-center font-mono text-xs text-on-surface-variant"
                            aria-label="Coming soon"
                          >
                            —
                          </span>
                        ) : isCompleted ? (
                          <span
                            className="w-6 text-center font-mono font-bold text-secondary"
                            aria-label="Completed"
                          >
                            ✓
                          </span>
                        ) : isSkipped ? (
                          <span
                            className="w-6 text-center font-mono font-bold text-amber-700 dark:text-amber-300"
                            aria-label="Skipped"
                          >
                            ✓
                          </span>
                        ) : (
                          <span
                            className="w-6 text-center font-mono font-bold text-primary"
                            aria-label="Not completed"
                          >
                            ✗
                          </span>
                        )}

                        <span className="text-on-surface">{lesson.cardTitle}</span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {lesson.comingSoon && (
                          <span className="text-[11px] px-2 py-0.5 rounded bg-surface-container-low text-on-surface-variant">
                            Coming soon (not required)
                          </span>
                        )}
                        {isSkipped && (
                          <span className="text-[11px] px-2 py-0.5 rounded bg-surface-container-low border border-outline-variant/45 text-on-surface-variant">
                            Skipped
                          </span>
                        )}
                        <code className="text-xs font-mono text-on-surface-variant bg-surface-container-low/70 px-2 py-0.5 rounded border border-outline-variant/30">
                          {lesson.id}
                        </code>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
