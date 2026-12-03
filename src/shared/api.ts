import type { Board, CoastData, Mirror } from './coast.ts';

// Saved on each post when it is created. A daily post names one of the made
// coasts; a community post carries the whole player-made coast (well under
// the 2 KB postData limit).
export type DailyPostData = { kind: 'daily'; day: string; coastId: string };

export type CommunityPostData = {
  kind: 'community';
  author: string;
  coast: { id: string; name: string; par: number; map: string[] };
};

export type PostData = DailyPostData | CommunityPostData;

export type PublishRequest = { name: string; map: string[] };

export type PublishResponse = { type: 'publish'; postId: string; url: string };

export type Stats = {
  // Players who have lit every ship.
  solvers: number;
  // Players whose best matches par.
  atPar: number;
  // How many players' best solutions use each cell, keyed by cell index.
  heat: Record<string, number>;
};

export type PuzzleResponse = {
  type: 'puzzle';
  kind: 'daily' | 'community';
  // Who built a community coast.
  author: string | null;
  // The post's day, or null for a community post or one made without a day.
  day: string | null;
  isToday: boolean;
  coast: CoastData;
  username: string | null;
  // The subreddit the post is in, for the "join" button.
  subredditName: string | null;
  best: number | null;
  // Today's streak, already lapsed if a day was missed.
  streak: number;
  longestStreak: number;
  stats: Stats;
};

// Mirrors as [cell, mirror] pairs, because JSON has no Map.
export type SolveRequest = { mirrors: Array<[number, Mirror]> };

export type SolveResponse = {
  type: 'solve';
  used: number;
  par: number;
  best: number;
  improved: boolean;
  // False for logged-out players: nothing was saved.
  saved: boolean;
  streak: number;
  longestStreak: number;
  stats: Stats;
};

export type ShareResponse = { type: 'share' };

export type JoinResponse = { type: 'join' };

export type ErrorResponse = { status: 'error'; message: string };

// The comment a player posts when they share their result. It never gives
// away where the mirrors go.
export const shareText = (name: string, used: number, par: number, streak: number) => {
  const mirrors = `${used} ${used === 1 ? 'mirror' : 'mirrors'}`;
  const score = used <= par ? `${mirrors}, right on par` : `${mirrors} (par ${par})`;
  const nights = streak > 1 ? ` ${streak} nights in a row.` : '';
  return `Lit every ship on ${name} with ${score}.${nights}`;
};

// Checks mirrors sent by a player: each must sit on its own water tile.
export const readMirrors = (
  board: Board,
  input: unknown
): Map<number, Mirror> | string => {
  if (!Array.isArray(input)) return 'mirrors must be a list';
  if (input.length > board.tiles.length) return 'too many mirrors';
  const mirrors = new Map<number, Mirror>();
  for (const entry of input) {
    if (!Array.isArray(entry) || entry.length !== 2) return 'each mirror is [cell, "/" or "\\"]';
    const [cell, mirror] = entry;
    if (typeof cell !== 'number' || !Number.isInteger(cell)) return 'cell must be a whole number';
    if (board.tiles[cell] !== 'water') return `cell ${cell} is not water`;
    if (mirror !== '/' && mirror !== '\\') return `bad mirror at ${cell}`;
    if (mirrors.has(cell)) return `two mirrors at ${cell}`;
    mirrors.set(cell, mirror);
  }
  return mirrors;
};

const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

export const readPostData = (data: unknown): PostData | null => {
  if (!data || typeof data !== 'object') return null;

  if ('kind' in data && data.kind === 'community') {
    if (!('author' in data) || !('coast' in data)) return null;
    const { author, coast } = data;
    if (typeof author !== 'string' || !coast || typeof coast !== 'object') return null;
    if (!('id' in coast) || !('name' in coast) || !('par' in coast) || !('map' in coast)) {
      return null;
    }
    const { id, name, par, map } = coast;
    if (typeof id !== 'string' || typeof name !== 'string') return null;
    if (typeof par !== 'number' || !isStringList(map)) return null;
    return { kind: 'community', author, coast: { id, name, par, map } };
  }

  // Daily posts ("kind" may be missing on the very first ones).
  if (!('day' in data) || !('coastId' in data)) return null;
  const { day, coastId } = data;
  if (typeof day !== 'string' || typeof coastId !== 'string') return null;
  return { kind: 'daily', day, coastId };
};
