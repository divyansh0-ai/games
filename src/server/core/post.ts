import { context, reddit, redis } from '@devvit/web/server';
import type { CommunityPostData, DailyPostData } from '../../shared/api.ts';
import type { CoastData } from '../../shared/coast.ts';
import { coastForDay, dayOf, formatDay } from '../../shared/daily.ts';

// Remembers which post holds each day's coast, so the scheduler, the install
// trigger and the moderator menu never post the same day twice.
const dailyPostKey = (day: string) => `daily:${day}`;

export const createDailyPost = async (
  day: string = dayOf(new Date())
): Promise<{ postId: string; created: boolean }> => {
  const existing = await redis.get(dailyPostKey(day));
  if (existing) return { postId: existing, created: false };

  const coast = coastForDay(day);
  const postData: DailyPostData = { kind: 'daily', day, coastId: coast.id };
  const post = await reddit.submitCustomPost({
    title: `Tonight's Coast · ${formatDay(day)} · ${coast.name}`,
    postData,
    textFallback: {
      text: 'Lightkeeper is a daily light-bending puzzle. Open this post in the Reddit app or on reddit.com to play.',
    },
  });
  await redis.set(dailyPostKey(day), post.id);
  return { postId: post.id, created: true };
};

// Community coasts, newest first by publish time. Kept so the best ones can be
// picked as future dailies.
export const COMMUNITY_KEY = 'community';

export const createCommunityPost = async (
  coast: CoastData,
  author: string
): Promise<string> => {
  const id = `u-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const postData: CommunityPostData = {
    kind: 'community',
    author,
    coast: { id, name: coast.name, par: coast.par, map: [...coast.map] },
  };
  const post = await reddit.submitCustomPost({
    title: `${coast.name} · a coast by u/${author} · par ${coast.par}`,
    postData,
    // Lets Reddit's safety checks see the player-written name.
    userGeneratedContent: { text: coast.name },
    textFallback: {
      text: `A Lightkeeper coast built by u/${author}. Open this post in the Reddit app or on reddit.com to play.`,
    },
  });
  await redis.zAdd(COMMUNITY_KEY, { member: post.id, score: Date.now() });
  return post.id;
};

export const postUrl = (postId: string) =>
  `https://reddit.com/r/${context.subredditName}/comments/${postId}`;
