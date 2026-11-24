import { Hono } from 'hono';
import type { TaskResponse } from '@devvit/web/server';
import { createDailyPost } from '../core/post';

export const scheduler = new Hono();

// Runs at midnight UTC (see "scheduler" in devvit.json).
scheduler.post('/daily-coast', async (c) => {
  try {
    const { postId, created } = await createDailyPost();
    console.log(created ? `Posted today's coast: ${postId}` : `Today's coast was already up: ${postId}`);
    return c.json<TaskResponse>({}, 200);
  } catch (error) {
    console.error(`Daily coast post failed: ${error}`);
    return c.json<TaskResponse>({}, 500);
  }
});
