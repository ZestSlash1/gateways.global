import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { DotModels } from '../src/server/dot-models.js';
import { conduitRoutes } from '../src/server/conduit-routes.js';
import { loadModelSetup } from '../src/server/model-sources.js';
import type { Platform } from '../src/server/platform.js';

const setup = loadModelSetup({
  OPENDOTS_MODEL: 'omniroute::auto/best-free',
  OPENDOTS_FALLBACK_MODEL: 'bonsai::bonsai-2-27b',
  OMNIROUTE_BASE_URL: 'https://gw.test/omniroute/v1',
  OMNIROUTE_API_KEY: 'k',
  BONSAI_BASE_URL: 'https://gw.test/v1',
  BONSAI_API_KEY: 'k',
});
const store = () => new DotModels(':memory:', setup, () => {});

describe('per-Dot models', () => {
  it('stores, lists, and clears a Dot model', () => {
    const models = store();
    expect(models.set('dot-1', 'omniroute::gemini/gemini-3.5-flash')).toBe(
      'omniroute::gemini/gemini-3.5-flash',
    );
    expect(models.all()).toEqual({ 'dot-1': 'omniroute::gemini/gemini-3.5-flash' });
    expect(models.set('dot-1', null)).toBeNull();
    expect(models.get('dot-1')).toBeUndefined();
  });

  it('refuses refs on sources that are not configured', () => {
    const models = store();
    expect(() => models.set('dot-1', 'openai::gpt-x')).toThrow(/configured source/);
    expect(() => models.set('dot-1', 'auto/best-free')).toThrow();
    expect(models.all()).toEqual({});
  });

  it('runs a Dot on its own model once one is set', () => {
    const models = store();
    expect(models.resolve('dot-1')).toBeUndefined();
    models.set('dot-1', 'omniroute::cfp/zai-org/glm-5.2');
    expect(models.resolve('dot-1')?.choice).toMatchObject({
      model: 'cfp/zai-org/glm-5.2',
      source: { name: 'omniroute' },
    });
  });

  it('uses the default, with a warning, when a stored source is no longer configured', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'dot-models-')), 'opendots.sqlite');
    new DotModels(file, setup, () => {}).set('dot-1', 'bonsai::bonsai-2-27b');
    const log = vi.fn();
    const withoutBonsai = new DotModels(
      file,
      loadModelSetup({ OPENDOTS_MODEL: 'omniroute::x', OMNIROUTE_BASE_URL: 'https://gw.test/o', OMNIROUTE_API_KEY: 'k' }),
      log,
    );
    expect(withoutBonsai.get('dot-1')).toBe('bonsai::bonsai-2-27b');
    expect(withoutBonsai.resolve('dot-1')).toBeUndefined();
    expect(log.mock.calls[0][0]).toMatch(/not configured; using the default/);
  });
});

describe('Conduit model and automation routes', () => {
  const tasks: Record<string, unknown>[] = [];
  const bindings = new Map<string, string>();
  const settings = { researchAllowed: true };
  const platform = {
    workspace: {
      dot: (id: string) => (id === 'dot-1' ? { id, name: 'Deliverability' } : undefined),
      conversations: () => [{ id: 'thread-1', dotId: 'dot-1', title: 'Daily check' }],
      taskThread: (id: string) => bindings.get(id),
      bindTask: (taskId: string, threadId: string) => bindings.set(taskId, threadId),
    },
    store: {
      tasks: () => tasks,
      settings: () => settings,
      createTask: (prompt: string, intervalSeconds: number | null) => {
        const task = { id: `task-${tasks.length + 1}`, prompt, status: 'queued', intervalSeconds, nextRunAt: null, createdAt: 1, updatedAt: 1, error: null, lease: null, leaseUntil: null };
        tasks.push(task);
        return task;
      },
    },
    setup: () => ({ missing: [] }),
    createConversation: async (dotId: string, title: string) => ({ id: 'thread-1', dotId, title }),
  } as unknown as Platform;
  const models = store();
  const app = conduitRoutes(platform, () => models);
  const send = (method: string, path: string, body?: unknown) =>
    app.request(path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  it('sets and clears a Dot model, and 404s an unknown Dot', async () => {
    const set = await send('PUT', '/conduit/dots/dot-1/model', { modelRef: 'omniroute::auto/best-fast' });
    expect(await set.json()).toEqual({ dotId: 'dot-1', modelRef: 'omniroute::auto/best-fast' });
    expect(await (await send('GET', '/conduit/dot-models')).json()).toEqual({ 'dot-1': 'omniroute::auto/best-fast' });
    expect((await send('PUT', '/conduit/dots/dot-1/model', { modelRef: 'nope::x' })).status).toBe(400);
    expect((await send('PUT', '/conduit/dots/ghost/model', { modelRef: null })).status).toBe(404);
    expect(await (await send('PUT', '/conduit/dots/dot-1/model', { modelRef: null })).json()).toEqual({ dotId: 'dot-1', modelRef: null });
  });

  it('creates an automation in a new conversation of that Dot and lists it with its Dot', async () => {
    const created = await send('POST', '/conduit/automations', {
      dotId: 'dot-1',
      prompt: 'Check bounce rates and propose pauses above 2%.',
      intervalSeconds: 86_400,
      title: 'Daily check',
    });
    expect(created.status).toBe(201);
    const listed = (await (await send('GET', '/conduit/automations')).json()) as Record<string, unknown>[];
    expect(listed).toEqual([
      expect.objectContaining({ id: 'task-1', dotId: 'dot-1', title: 'Daily check', intervalSeconds: 86_400 }),
    ]);
    expect(listed[0]).not.toHaveProperty('lease');
  });

  it('refuses bad schedules, unknown Dots, and runs while research is off', async () => {
    const body = { dotId: 'dot-1', prompt: 'Check things.', intervalSeconds: 10 };
    expect((await send('POST', '/conduit/automations', body)).status).toBe(400);
    expect((await send('POST', '/conduit/automations', { ...body, dotId: 'ghost', intervalSeconds: null })).status).toBe(404);
    settings.researchAllowed = false;
    expect((await send('POST', '/conduit/automations', { ...body, intervalSeconds: null })).status).toBe(403);
    settings.researchAllowed = true;
  });
});
