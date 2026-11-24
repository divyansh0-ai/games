import type { CoastData } from './coast.ts';
import { COASTS } from './coasts.ts';

// Days are UTC calendar dates written as YYYY-MM-DD. A new coast goes up at
// midnight UTC, which is 5:30 am in India and 4 pm Pacific the evening before.

const DAY_MS = 86_400_000;

// The day the first daily coast went up. Day numbers count from here.
export const FIRST_DAY = '2026-11-24';

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const isDay = (value: unknown): value is string =>
  typeof value === 'string' &&
  DAY_PATTERN.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

export const dayOf = (date: Date): string => date.toISOString().slice(0, 10);

const startOf = (day: string) => Date.parse(`${day}T00:00:00Z`);

export const addDays = (day: string, days: number): string =>
  dayOf(new Date(startOf(day) + days * DAY_MS));

export const dayNumber = (day: string): number =>
  Math.round((startOf(day) - startOf(FIRST_DAY)) / DAY_MS);

// Placeholder rotation through the starter coasts until a schedule of daily
// coasts (made in the editor) replaces it.
export const coastForDay = (day: string): CoastData => {
  const count = COASTS.length;
  const index = ((dayNumber(day) % count) + count) % count;
  const coast = COASTS[index];
  if (!coast) throw new Error(`No coast for ${day}`);
  return coast;
};

export const coastById = (id: string): CoastData | undefined =>
  COASTS.find((coast) => coast.id === id);

// "Sat 28 Nov"
export const formatDay = (day: string): string =>
  new Date(startOf(day)).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });

export type Streak = {
  // The last day a daily coast was solved on its own day.
  lastDay: string | null;
  current: number;
  longest: number;
};

export const NO_STREAK: Streak = { lastDay: null, current: 0, longest: 0 };

// Solving today's coast on its day keeps the streak going if yesterday's was
// solved too; otherwise it starts again at 1. Solving twice in a day changes
// nothing.
export const advanceStreak = (streak: Streak, day: string): Streak => {
  if (streak.lastDay === day) return streak;
  const current =
    streak.lastDay !== null && addDays(streak.lastDay, 1) === day
      ? streak.current + 1
      : 1;
  return { lastDay: day, current, longest: Math.max(streak.longest, current) };
};

// What the player sees as their streak today: a streak whose last solve was
// before yesterday has already lapsed.
export const liveStreak = (streak: Streak, today: string): number => {
  if (streak.lastDay === null) return 0;
  if (streak.lastDay === today || addDays(streak.lastDay, 1) === today) {
    return streak.current;
  }
  return 0;
};

export const parseStreak = (raw: string | undefined): Streak => {
  if (!raw) return NO_STREAK;
  try {
    const value: unknown = JSON.parse(raw);
    if (
      value &&
      typeof value === 'object' &&
      'lastDay' in value &&
      'current' in value &&
      'longest' in value &&
      (value.lastDay === null || isDay(value.lastDay)) &&
      typeof value.current === 'number' &&
      typeof value.longest === 'number'
    ) {
      return { lastDay: value.lastDay, current: value.current, longest: value.longest };
    }
  } catch {
    // Fall through to no streak.
  }
  return NO_STREAK;
};

export const FLAIR_PREFIX = 'Keeper ·';

export const streakFlair = (nights: number): string =>
  `${FLAIR_PREFIX} ${nights} ${nights === 1 ? 'night' : 'nights'}`;
