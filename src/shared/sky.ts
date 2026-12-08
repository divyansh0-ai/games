// Each coast has a sky: the time of day and weather it is played in. It only
// changes how the coast looks and sounds, never the puzzle.

export type Sky = 'night' | 'dawn' | 'sunset' | 'storm' | 'galaxy';

export const SKIES: readonly Sky[] = ['night', 'dawn', 'sunset', 'storm', 'galaxy'];

// A short name for each sky, for the feed splash.
export const SKY_NAMES: Readonly<Record<Sky, string>> = {
  night: 'Moonlit night',
  dawn: 'Sunrise',
  sunset: 'Sunset',
  storm: 'Thunderstorm',
  galaxy: 'Starry night',
};

export const isSky = (value: unknown): value is Sky =>
  typeof value === 'string' && SKIES.some((sky) => sky === value);

// A coast's own sky, or one picked from its id, so a coast without one (such
// as a player's) always gets the same sky.
export const skyFor = (coast: { id: string; sky?: Sky }): Sky => {
  if (coast.sky) return coast.sky;
  let hash = 2166136261;
  for (const char of coast.id) hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 16777619) >>> 0;
  return SKIES[hash % SKIES.length] ?? 'night';
};
