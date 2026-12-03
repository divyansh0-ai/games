import { Hono } from 'hono';
import type { Context as HonoContext } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';
import type {
  ErrorResponse,
  JoinResponse,
  PublishResponse,
  PuzzleResponse,
  ShareResponse,
  SolveResponse,
  Stats,
} from '../../shared/api.ts';
import { readMirrors, readPostData, shareText } from '../../shared/api.ts';
import type { CoastData } from '../../shared/coast.ts';
import { parseCoast } from '../../shared/coast.ts';
import { traceBeam } from '../../shared/beam.ts';
import { checkDraft } from '../../shared/draft.ts';
import { createCommunityPost, postUrl } from '../core/post';
import {
  FLAIR_PREFIX,
  advanceStreak,
  coastById,
  coastForDay,
  dayOf,
  liveStreak,
  parseStreak,
  streakFlair,
} from '../../shared/daily.ts';

// Redis is separate for each subreddit the app is installed in.
const keys = {
  // userId -> fewest mirrors
  best: (postId: string) => `best:${postId}`,
  // userId -> JSON list of the cells in that best solution
  layout: (postId: string) => `layout:${postId}`,
  // solvers, atPar
  stats: (postId: string) => `stats:${postId}`,
  // cell -> how many players' best solutions use it
  heat: (postId: string) => `heat:${postId}`,
  streak: (userId: string) => `streak:${userId}`,
  // userId -> 1 once they have shared their result in the comments
  shared: (postId: string) => `shared:${postId}`,
};

const isPostId = (id: string): id is `t3_${string}` => id.startsWith('t3_');

const today = () => dayOf(new Date());

const fail = (c: HonoContext, message: string, status: 400 | 500 = 400) =>
  c.json<ErrorResponse>({ status: 'error', message }, status);

type PostPuzzle = {
  kind: 'daily' | 'community';
  day: string | null;
  author: string | null;
  coast: CoastData;
};

// A daily post names its day and coast; a community post carries its coast.
// Any other post (for example one made by an older version) plays today's
// coast without counting toward streaks.
const puzzleForPost = (): PostPuzzle => {
  const data = readPostData(context.postData);
  if (data?.kind === 'community') {
    return { kind: 'community', day: null, author: data.author, coast: data.coast };
  }
  const coast = data ? coastById(data.coastId) : undefined;
  if (data && coast) return { kind: 'daily', day: data.day, author: null, coast };
  return { kind: 'daily', day: null, author: null, coast: coastForDay(today()) };
};

const readStats = async (postId: string): Promise<Stats> => {
  const [stats, heat] = await Promise.all([
    redis.hGetAll(keys.stats(postId)),
    redis.hGetAll(keys.heat(postId)),
  ]);
  const counts: Record<string, number> = {};
  for (const [cell, value] of Object.entries(heat)) {
    const count = Number(value);
    if (count > 0) counts[cell] = count;
  }
  return {
    solvers: Number(stats.solvers ?? 0),
    atPar: Number(stats.atPar ?? 0),
    heat: counts,
  };
};

const readLayout = (raw: string | undefined): number[] => {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((cell) => Number.isInteger(cell)) : [];
  } catch {
    return [];
  }
};

// Shows the streak as flair, but never replaces flair the player chose.
const updateFlair = async (nights: number) => {
  const { subredditName, username } = context;
  if (!username || !subredditName) return;
  try {
    const subreddit = await reddit.getCurrentSubreddit();
    const { users } = await subreddit.getUserFlair({ usernames: [username] });
    const current = users[0]?.flairText ?? '';
    if (current && !current.startsWith(FLAIR_PREFIX)) return;
    await reddit.setUserFlair({ subredditName, username, text: streakFlair(nights) });
  } catch (error) {
    console.error(`Could not set flair for ${username}:`, error);
  }
};

export const api = new Hono();

api.get('/puzzle', async (c) => {
  const { postId, userId } = context;
  if (!postId) return fail(c, 'postId is missing from the request');

  try {
    const { kind, day, author, coast } = puzzleForPost();
    const [best, streakRaw, stats, username] = await Promise.all([
      userId ? redis.hGet(keys.best(postId), userId) : undefined,
      userId ? redis.get(keys.streak(userId)) : undefined,
      readStats(postId),
      reddit.getCurrentUsername(),
    ]);
    const streak = parseStreak(streakRaw);
    return c.json<PuzzleResponse>({
      type: 'puzzle',
      kind,
      author,
      day,
      isToday: day === today(),
      coast,
      username: username ?? null,
      subredditName: context.subredditName ?? null,
      best: best === undefined ? null : Number(best),
      streak: liveStreak(streak, today()),
      longestStreak: streak.longest,
      stats,
    });
  } catch (error) {
    console.error(`Puzzle load failed for ${postId}:`, error);
    return fail(c, 'Could not load the coast', 500);
  }
});

api.post('/solve', async (c) => {
  const { postId, userId } = context;
  if (!postId) return fail(c, 'postId is missing from the request');

  const { day, coast } = puzzleForPost();
  const board = parseCoast(coast.map);
  const body: unknown = await c.req.json().catch(() => null);
  const mirrors = readMirrors(
    board,
    body && typeof body === 'object' && 'mirrors' in body ? body.mirrors : undefined
  );
  if (typeof mirrors === 'string') return fail(c, mirrors);
  // Never trust the client's word that it solved the coast.
  if (!traceBeam(board, mirrors).solved) return fail(c, 'Not every ship is lit');

  const used = mirrors.size;
  const par = coast.par;

  try {
    if (!userId) {
      return c.json<SolveResponse>({
        type: 'solve',
        used,
        par,
        best: used,
        improved: false,
        saved: false,
        streak: 0,
        longestStreak: 0,
        stats: await readStats(postId),
      });
    }

    const previousRaw = await redis.hGet(keys.best(postId), userId);
    const previous = previousRaw === undefined ? null : Number(previousRaw);
    const improved = previous === null || used < previous;

    if (improved) {
      const cells = [...mirrors.keys()];
      const oldCells = readLayout(await redis.hGet(keys.layout(postId), userId));
      await Promise.all([
        ...oldCells.map((cell) => redis.hIncrBy(keys.heat(postId), String(cell), -1)),
        ...cells.map((cell) => redis.hIncrBy(keys.heat(postId), String(cell), 1)),
        redis.hSet(keys.best(postId), { [userId]: String(used) }),
        redis.hSet(keys.layout(postId), { [userId]: JSON.stringify(cells) }),
      ]);
      if (previous === null) await redis.hIncrBy(keys.stats(postId), 'solvers', 1);
      if (used <= par && (previous === null || previous > par)) {
        await redis.hIncrBy(keys.stats(postId), 'atPar', 1);
      }
    }

    // Only today's coast, solved today, counts toward a streak.
    let streak = parseStreak(await redis.get(keys.streak(userId)));
    const now = today();
    if (day === now) {
      const next = advanceStreak(streak, now);
      if (next !== streak) {
        streak = next;
        await redis.set(keys.streak(userId), JSON.stringify(next));
        await updateFlair(next.current);
      }
    }

    return c.json<SolveResponse>({
      type: 'solve',
      used,
      par,
      best: previous === null ? used : Math.min(previous, used),
      improved,
      saved: true,
      streak: liveStreak(streak, now),
      longestStreak: streak.longest,
      stats: await readStats(postId),
    });
  } catch (error) {
    console.error(`Solve failed for ${postId}:`, error);
    return fail(c, 'Could not save your solution', 500);
  }
});

// Publishes a player-built coast as its own post. The draft is checked again
// here: never trust the editor's word that it can be solved.
api.post('/coasts', async (c) => {
  const { userId, username } = context;
  if (!userId || !username) return fail(c, 'Log in to Reddit to publish a coast');

  const body: unknown = await c.req.json().catch(() => null);
  const isObject = !!body && typeof body === 'object';
  const check = checkDraft(
    isObject && 'name' in body ? body.name : undefined,
    isObject && 'map' in body ? body.map : undefined
  );
  if (!check.ok) return fail(c, check.problem);

  try {
    // One coast a minute per player keeps the subreddit from being flooded.
    const cooldown = `publish-cooldown:${userId}`;
    if (await redis.get(cooldown)) {
      return fail(c, 'You just published a coast. Try again in a minute.');
    }
    await redis.set(cooldown, '1', { expiration: new Date(Date.now() + 60_000) });

    const postId = await createCommunityPost(check.coast, username);
    return c.json<PublishResponse>({ type: 'publish', postId, url: postUrl(postId) });
  } catch (error) {
    console.error(`Publish failed for ${username}:`, error);
    return fail(c, 'Could not publish your coast', 500);
  }
});

// Posts the player's result as a comment from their own account, once per
// post, so the thread fills with scores (never with the answer).
api.post('/share', async (c) => {
  const { postId, userId } = context;
  if (!postId || !isPostId(postId)) return fail(c, 'postId is missing from the request');
  if (!userId) return fail(c, 'Log in to Reddit to share your result');

  try {
    const bestRaw = await redis.hGet(keys.best(postId), userId);
    if (bestRaw === undefined) return fail(c, 'Light every ship first');
    if (await redis.hGet(keys.shared(postId), userId)) {
      return fail(c, 'You have already shared this coast');
    }
    const { day, coast } = puzzleForPost();
    const now = today();
    const streak = day === now ? liveStreak(parseStreak(await redis.get(keys.streak(userId))), now) : 0;
    await reddit.submitComment({
      id: postId,
      text: shareText(coast.name, Number(bestRaw), coast.par, streak),
      runAs: 'USER',
    });
    await redis.hSet(keys.shared(postId), { [userId]: '1' });
    return c.json<ShareResponse>({ type: 'share' });
  } catch (error) {
    console.error(`Share failed for ${postId}:`, error);
    return fail(c, 'Could not post your comment', 500);
  }
});

// Joins the subreddit for the player, so tomorrow's coast shows in their feed.
api.post('/join', async (c) => {
  if (!context.userId) return fail(c, 'Log in to Reddit to join');
  try {
    await reddit.subscribeToCurrentSubreddit();
    return c.json<JoinResponse>({ type: 'join' });
  } catch (error) {
    console.error('Join failed:', error);
    return fail(c, 'Could not join the subreddit', 500);
  }
});
