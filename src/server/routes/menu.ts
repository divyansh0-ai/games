import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { createDailyPost, postUrl } from '../core/post';

export const menu = new Hono();

// Lets a moderator post today's coast by hand, or jump to it if it is up.
menu.post('/post-today', async (c) => {
  try {
    const { postId } = await createDailyPost();
    return c.json<UiResponse>({ navigateTo: postUrl(postId) }, 200);
  } catch (error) {
    console.error(`Error creating today's post: ${error}`);
    return c.json<UiResponse>({ showToast: "Could not post today's coast" }, 400);
  }
});
