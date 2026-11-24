import { Hono } from 'hono';
import type { OnAppInstallRequest, TriggerResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { createDailyPost } from '../core/post';

export const triggers = new Hono();

// Post today's coast straight away, so a new install is never empty until
// the first midnight.
triggers.post('/on-app-install', async (c) => {
  try {
    const input = await c.req.json<OnAppInstallRequest>();
    const { postId } = await createDailyPost();
    return c.json<TriggerResponse>(
      {
        status: 'success',
        message: `Today's coast is post ${postId} in r/${context.subredditName} (trigger: ${input.type})`,
      },
      200
    );
  } catch (error) {
    console.error(`Error creating today's post: ${error}`);
    return c.json<TriggerResponse>(
      { status: 'error', message: "Failed to post today's coast" },
      400
    );
  }
});
