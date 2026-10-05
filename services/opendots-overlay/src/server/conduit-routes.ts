// Conduit gateway route (gateways.global overlay, not part of upstream OpenDots).
// Mounted under /api, so the owner-token, origin, and JSON checks in app.ts
// apply. Conduit's /api/agents/opendots proxy is the only intended caller.
import { Hono } from 'hono';
import { z } from 'zod';
import type { Platform } from './platform.js';
import { loadModelSetup, modelCatalog } from './model-sources.js';
import { dotModels as sharedDotModels, type DotModels } from './dot-models.js';

const TURN_TIMEOUT_MS = 5 * 60_000;
const CATALOG_TTL_MS = 60_000;
// Same bounds as upstream's /api/tasks: one minute to one year, or null for one run.
const intervalSeconds = z.number().int().min(60).max(31_536_000).nullable();

export function conduitRoutes(
  platform: Platform,
  dotModels: () => DotModels = sharedDotModels,
) {
  const app = new Hono();
  const models = loadModelSetup();

  // Per-Dot model choice. A Dot with no entry runs on the default model.
  app.get('/conduit/dot-models', (c) => c.json(dotModels().all()));
  app.put('/conduit/dots/:id/model', async (c) => {
    const parsed = z
      .object({ modelRef: z.string().trim().max(300).nullable() })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success)
      return c.json(
        { error: 'Send modelRef as "<source>::<model id>", or null for the default.' },
        400,
      );
    const id = c.req.param('id');
    if (!platform.workspace.dot(id)) return c.json({ error: 'Dot not found.' }, 404);
    try {
      return c.json({ dotId: id, modelRef: dotModels().set(id, parsed.data.modelRef || null) });
    } catch (error) {
      return c.json(
        { error: error instanceof Error ? error.message : 'Invalid model.' },
        400,
      );
    }
  });

  // Automations are upstream's scheduled tasks. Each runs in a conversation that
  // belongs to one Dot; this joins them so Conduit can list and create per Dot.
  app.get('/conduit/automations', (c) => {
    const threads = new Map(
      platform.workspace.conversations().map((thread) => [thread.id, thread]),
    );
    return c.json(
      platform.store.tasks().map((task) => {
        const threadId = platform.workspace.taskThread(task.id) ?? null;
        const thread = threadId ? threads.get(threadId) : undefined;
        return {
          id: task.id,
          prompt: task.prompt,
          status: task.status,
          intervalSeconds: task.intervalSeconds,
          nextRunAt: task.nextRunAt,
          createdAt: task.createdAt,
          updatedAt: task.updatedAt,
          error: task.error,
          threadId,
          dotId: thread?.dotId ?? null,
          title: thread?.title ?? null,
        };
      }),
    );
  });
  app.post('/conduit/automations', async (c) => {
    const parsed = z
      .object({
        dotId: z.string().min(1),
        prompt: z.string().trim().min(3).max(4000),
        intervalSeconds,
        title: z.string().trim().min(1).max(120).optional(),
      })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success)
      return c.json(
        {
          error:
            'Send a dotId, a prompt of 3 to 4,000 characters, and intervalSeconds (60 or more, or null to run once).',
        },
        400,
      );
    // Upstream's own task route has the same gate.
    if (!platform.store.settings().researchAllowed)
      return c.json(
        { error: 'Automations need research allowed in the workspace settings.' },
        403,
      );
    const missing = platform.setup().missing;
    if (missing.length)
      return c.json({ error: `Setup required: ${missing.join(', ')}.` }, 503);
    const { dotId, prompt } = parsed.data;
    if (!platform.workspace.dot(dotId)) return c.json({ error: 'Dot not found.' }, 404);
    const conversation = await platform.createConversation(
      dotId,
      parsed.data.title ?? `Automation: ${prompt.slice(0, 80)}`,
    );
    const task = platform.store.createTask(prompt, parsed.data.intervalSeconds);
    platform.workspace.bindTask(task.id, conversation.id);
    return c.json(
      { ...task, threadId: conversation.id, dotId, title: conversation.title },
      201,
    );
  });
  let catalog: { at: number; body: Promise<unknown> } | undefined;
  // Every model a Dot could use, from all configured sources. Cached for a
  // minute: OmniRoute's list takes over a second, and a source that is down
  // shows up as ok: false rather than an error.
  app.get('/conduit/models', async (c) => {
    if (!catalog || Date.now() - catalog.at > CATALOG_TTL_MS)
      catalog = {
        at: Date.now(),
        body: modelCatalog(models).then((result) => ({
          primary: models.primary?.ref ?? null,
          fallback: models.fallback?.ref ?? null,
          ...result,
        })),
      };
    return c.json(await catalog.body);
  });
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
