import { safeLocalStorageGet, safeLocalStorageSet } from './safeStorage';

export const STREAK_STORAGE_KEY = 'gitstart-streak-v1';

export interface StreakState {
  streakDays: number;
  practicedToday: boolean;
  totalActiveDays: number;
}

export function getLocalDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getPreviousDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() - 1);
  return getLocalDateKey(dt);
}

export function normalizeStreakDates(rawDates: unknown): string[] {
  if (!Array.isArray(rawDates)) return [];
  const valid = rawDates.filter(
    (item): item is string => typeof item === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item)
  );
  return Array.from(new Set(valid)).sort();
}

export function getStoredStreakDates(): string[] {
  try {
    const raw = safeLocalStorageGet(STREAK_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return normalizeStreakDates(parsed);
  } catch {
    return [];
  }
}

export function saveStoredStreakDates(dates: string[]): StreakState {
  const clean = normalizeStreakDates(dates);
  safeLocalStorageSet(STREAK_STORAGE_KEY, JSON.stringify(clean), { trackFailure: false });
  return computeStreakState(clean);
}

export function computeStreakState(dates: string[]): StreakState {
  if (dates.length === 0) {
    return { streakDays: 0, practicedToday: false, totalActiveDays: 0 };
  }

  const dateSet = new Set(dates);
  const todayKey = getLocalDateKey();
  const yesterdayKey = getPreviousDateKey(todayKey);
  const practicedToday = dateSet.has(todayKey);

  // Count consecutive days ending today, or ending yesterday if learner hasn't checked in today yet
  let cursor = practicedToday ? todayKey : dateSet.has(yesterdayKey) ? yesterdayKey : '';
  let streakDays = 0;

  while (cursor && dateSet.has(cursor)) {
    streakDays += 1;
    cursor = getPreviousDateKey(cursor);
  }

  return {
    streakDays,
    practicedToday,
    totalActiveDays: dateSet.size,
  };
}

export function getStreakState(): StreakState {
  return computeStreakState(getStoredStreakDates());
}

export function recordActivityToday(): StreakState {
  const todayKey = getLocalDateKey();
  const existing = getStoredStreakDates();
  if (!existing.includes(todayKey)) {
    const updated = [...existing, todayKey].sort();
    safeLocalStorageSet(STREAK_STORAGE_KEY, JSON.stringify(updated));
    return computeStreakState(updated);
  }
  return computeStreakState(existing);
}
