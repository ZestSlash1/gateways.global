// Conduit gateway route (gateways.global overlay, not part of upstream OpenDots).
// Mounted under /api, so the owner-token, origin, and JSON checks in app.ts
// apply. Conduit's /api/agents/opendots proxy is the only intended caller.
import { Hono } from 'hono';
import { z } from 'zod';
import type { Platform } from './platform.js';

const TURN_TIMEOUT_MS = 5 * 60_000;

export function conduitRoutes(platform: Platform) {
  const app = new Hono();
  app.post('/conduit/turn', async (c) => {
    const parsed = z
      .object({
        dotId: z.string().min(1),
        prompt: z.string().trim().min(3).max(4000),
        threadId: z.string().optional(),
        title: z.string().trim().min(1).max(120).optional(),
      })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success)
      return c.json(
        { error: 'Send a dotId and a prompt of 3 to 4,000 characters.' },
        400,
      );
    const missing = platform.setup().missing;
    if (missing.length)
      return c.json({ error: `Setup required: ${missing.join(', ')}.` }, 503);
    const { dotId, prompt } = parsed.data;
    let threadId = parsed.data.threadId;
    try {
      if (threadId) {
        if (platform.workspace.requireThread(threadId).dotId !== dotId)
          return c.json({ error: 'Conversation belongs to another Dot.' }, 403);
      } else {
        const conversation = await platform.createConversation(
          dotId,
          parsed.data.title ?? 'Conduit request',
        );
        threadId = conversation.id;
      }
    } catch (error) {
      return c.json(
        {
          error:
            error instanceof Error
              ? error.message
              : 'Conversation unavailable.',
        },
        404,
      );
    }
    const signal = AbortSignal.any([
      c.req.raw.signal,
      AbortSignal.timeout(TURN_TIMEOUT_MS),
    ]);
    try {
      const text = await platform.turn(threadId, prompt, signal);
      return c.json({ threadId, text });
    } catch (error) {
      return c.json(
        {
          threadId,
          error: error instanceof Error ? error.message : 'Turn failed.',
        },
        502,
      );
    }
  });
  return app;
}
