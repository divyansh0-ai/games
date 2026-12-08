import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  FIRST_DAY,
  NO_STREAK,
  addDays,
  advanceStreak,
  coastById,
  coastForDay,
  dayNumber,
  dayOf,
  formatDay,
  isDay,
  liveStreak,
  parseStreak,
  streakFlair,
} from '../shared/daily.ts';
import { COASTS } from '../shared/coasts.ts';
import { SKIES, isSky, skyFor } from '../shared/sky.ts';

describe('days', () => {
  it('reads and writes UTC dates', () => {
    assert.equal(dayOf(new Date('2026-11-24T23:59:59Z')), '2026-11-24');
    assert.equal(addDays('2026-11-30', 1), '2026-12-01');
    assert.equal(addDays('2026-12-31', 1), '2027-01-01');
    assert.equal(addDays('2026-03-01', -1), '2026-02-28');
    assert.equal(dayNumber(FIRST_DAY), 0);
    assert.equal(dayNumber('2026-12-08'), 14);
    assert.equal(formatDay('2026-11-28'), 'Sat 28 Nov');
  });

  it('checks the day format', () => {
    assert.equal(isDay('2026-11-24'), true);
    assert.equal(isDay('2026-13-40'), false);
    assert.equal(isDay('24-11-2026'), false);
    assert.equal(isDay(20261124), false);
  });

  it('rotates through the coasts, also before the first day', () => {
    assert.equal(coastForDay(FIRST_DAY), COASTS[0]);
    assert.equal(coastForDay(addDays(FIRST_DAY, COASTS.length)), COASTS[0]);
    assert.equal(coastForDay(addDays(FIRST_DAY, -1)), COASTS[COASTS.length - 1]);
    assert.equal(coastById('the-reef')?.name, 'The Reef');
    assert.equal(coastById('nope'), undefined);
  });
});

describe('streaks', () => {
  it('start at 1, grow on consecutive days and reset after a gap', () => {
    let streak = advanceStreak(NO_STREAK, '2026-11-24');
    assert.deepEqual(streak, { lastDay: '2026-11-24', current: 1, longest: 1 });
    streak = advanceStreak(streak, '2026-11-25');
    streak = advanceStreak(streak, '2026-11-26');
    assert.equal(streak.current, 3);
    streak = advanceStreak(streak, '2026-11-28');
    assert.deepEqual(streak, { lastDay: '2026-11-28', current: 1, longest: 3 });
  });

  it('do not change when the same day is solved twice', () => {
    const once = advanceStreak(NO_STREAK, '2026-11-24');
    assert.equal(advanceStreak(once, '2026-11-24'), once);
  });

  it('show as lapsed once a whole day is missed', () => {
    const streak = { lastDay: '2026-11-24', current: 4, longest: 4 };
    assert.equal(liveStreak(streak, '2026-11-24'), 4);
    assert.equal(liveStreak(streak, '2026-11-25'), 4);
    assert.equal(liveStreak(streak, '2026-11-26'), 0);
    assert.equal(liveStreak(NO_STREAK, '2026-11-26'), 0);
  });

  it('survive a round trip through storage and reject junk', () => {
    const streak = { lastDay: '2026-11-24', current: 2, longest: 5 };
    assert.deepEqual(parseStreak(JSON.stringify(streak)), streak);
    assert.equal(parseStreak(undefined), NO_STREAK);
    assert.equal(parseStreak('not json'), NO_STREAK);
    assert.equal(parseStreak('{"lastDay":"x","current":1,"longest":1}'), NO_STREAK);
  });

  it('read naturally as flair', () => {
    assert.equal(streakFlair(1), 'Keeper · 1 night');
    assert.equal(streakFlair(7), 'Keeper · 7 nights');
  });
});

describe('skies', () => {
  it('gives every starter coast its own sky, two of each', () => {
    const counts = new Map<string, number>();
    for (const coast of COASTS) {
      assert.ok(coast.sky && isSky(coast.sky), coast.id);
      counts.set(coast.sky, (counts.get(coast.sky) ?? 0) + 1);
    }
    for (const sky of SKIES) assert.equal(counts.get(sky), 2, sky);
  });

  it('picks the same sky for a coast without one, every time', () => {
    const coast = { id: 'u-mk3x9a1' };
    assert.ok(isSky(skyFor(coast)));
    assert.equal(skyFor(coast), skyFor({ id: 'u-mk3x9a1' }));
    assert.equal(skyFor({ id: 'u-mk3x9a1', sky: 'storm' }), 'storm');
    const picked = new Set(Array.from({ length: 40 }, (_, i) => skyFor({ id: `u-${i}` })));
    assert.equal(picked.size, SKIES.length);
  });
});
