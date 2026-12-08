import { Hono } from 'hono';
import type { Context as HonoContext } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';
import type {
  CommentResponse,
  ErrorResponse,
  PublishResponse,
  PuzzleResponse,
  SolveResponse,
  Stats,
  SubscribeResponse,
} from '../../shared/api.ts';
import { readMirrors, readPostData } from '../../shared/api.ts';
import { shareLine } from '../../shared/share.ts';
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
  // userId -> the id of the comment they shared on this post ("pending"
  // while it is being posted)
  comment: (postId: string) => `comment:${postId}`,
  // userId -> "1" once they joined the subreddit from the game
  joined: 'joined',
};

const today = () => dayOf(new Date());

const fail = (c: HonoContext, message: string, status: 400 | 401 | 500 = 400) =>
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
    const [best, streakRaw, stats, username, comment, joined] = await Promise.all([
      userId ? redis.hGet(keys.best(postId), userId) : undefined,
      userId ? redis.get(keys.streak(userId)) : undefined,
      readStats(postId),
      reddit.getCurrentUsername(),
      userId ? redis.hGet(keys.comment(postId), userId) : undefined,
      userId ? redis.hGet(keys.joined, userId) : undefined,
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
      subredditName: context.subredditName,
      best: best === undefined ? null : Number(best),
      streak: liveStreak(streak, today()),
      longestStreak: streak.longest,
      stats,
      commented: comment !== undefined,
      joined: joined !== undefined,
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

// Posts the player's result as a comment on this post, from their account:
// the coast's name, their fewest mirrors against par and their streak, never
// where the mirrors go. The text comes from what was saved, not from the
// client, and each player can share once per post.
api.post('/comment', async (c) => {
  const { postId, userId } = context;
  if (!postId) return fail(c, 'postId is missing from the request');
  if (!userId) return fail(c, 'Log in to Reddit to comment', 401);

  try {
    const best = await redis.hGet(keys.best(postId), userId);
    if (best === undefined) return fail(c, 'Light every ship first');

    // Claim the comment before posting it, so a double tap posts only once.
    const claimed = await redis.hSetNX(keys.comment(postId), userId, 'pending');
    if (!claimed) return c.json<CommentResponse>({ type: 'comment', status: 'already' });

    const { coast } = puzzleForPost();
    const streak = liveStreak(parseStreak(await redis.get(keys.streak(userId))), today());
    const text = shareLine({ coastName: coast.name, best: Number(best), par: coast.par, streak });
    try {
      const comment = await reddit.submitComment({ id: postId, text, runAs: 'USER' });
      await redis.hSet(keys.comment(postId), { [userId]: comment.id });
    } catch (error) {
      // Let the player try again.
      await redis.hDel(keys.comment(postId), [userId]);
      throw error;
    }
    return c.json<CommentResponse>({ type: 'comment', status: 'posted' });
  } catch (error) {
    console.error(`Comment failed for ${userId} on ${postId}:`, error);
    return fail(c, 'Could not post your comment', 500);
  }
});

// Subscribes the player to this subreddit, so tomorrow's coast shows up in
// their feed.
api.post('/subscribe', async (c) => {
  const { userId } = context;
  if (!userId) return fail(c, 'Log in to Reddit to join', 401);

  try {
    await reddit.subscribeToCurrentSubreddit();
    await redis.hSet(keys.joined, { [userId]: '1' });
    return c.json<SubscribeResponse>({ type: 'subscribe' });
  } catch (error) {
    console.error(`Subscribe failed for ${userId}:`, error);
    return fail(c, 'Could not join the subreddit', 500);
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
