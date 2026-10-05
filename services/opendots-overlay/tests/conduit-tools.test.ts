import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  conduitBridgeConfig,
  conduitTools,
  proposedAction,
} from '../src/server/conduit-tools.js';

const config = { url: 'http://conduit.test', token: 'x'.repeat(32) };
const dot = { id: 'dot-1', name: 'Scout' };
const signal = new AbortController().signal;
const tool = (name: string, check = () => {}) => {
  const found = conduitTools(dot, 'thread-1', check, signal, config).find(
    (candidate) => candidate.name === name,
  );
  if (!found) throw new Error(`missing ${name}`);
  return found;
};
const ok = (body: unknown) =>
  vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
afterEach(() => vi.unstubAllGlobals());

describe('Conduit bridge tools', () => {
  it('stays disabled without a URL and a 24+ character token', () => {
    expect(conduitBridgeConfig({})).toBeUndefined();
    expect(
      conduitBridgeConfig({
        CONDUIT_URL: 'http://c',
        CONDUIT_AGENT_BRIDGE_TOKEN: 'short',
      }),
    ).toBeUndefined();
    expect(conduitTools(dot, 't', () => {}, signal, undefined)).toEqual([]);
    expect(
      conduitBridgeConfig({
        CONDUIT_URL: 'http://c/',
        CONDUIT_AGENT_BRIDGE_TOKEN: 'y'.repeat(24),
      }),
    ).toEqual({ url: 'http://c', token: 'y'.repeat(24) });
  });

  it('only offers read and propose tools', () => {
    expect(
      conduitTools(dot, 't', () => {}, signal, config).map((t) => t.name),
    ).toEqual([
      'conduit_overview',
      'conduit_list_proposals',
      'conduit_propose_action',
    ]);
  });

  it('rejects send, resume, and delete actions at the schema', () => {
    for (const type of ['blast_start', 'campaign_resume', 'campaign_delete'])
      expect(
        proposedAction.safeParse({ type, campaignId: crypto.randomUUID() })
          .success,
      ).toBe(false);
    expect(
      proposedAction.safeParse({
        type: 'campaign_pause',
        campaignId: crypto.randomUUID(),
      }).success,
    ).toBe(true);
  });

  it('posts proposals with the bridge token and Dot identity', async () => {
    const fetchMock = ok({ id: 'p1', status: 'pending' });
    vi.stubGlobal('fetch', fetchMock);
    const action = {
      type: 'recommendation',
      title: 'Rest domain',
      detail: 'Pause sends for a week.',
    };
    await expect(
      tool('conduit_propose_action').execute?.({
        action,
        rationale: 'Bounce rate is above two percent.',
      } as never),
    ).resolves.toEqual({ id: 'p1', status: 'pending' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://conduit.test/api/webhooks/agent-bridge/proposals');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe(`Bearer ${config.token}`);
    expect(JSON.parse(init.body)).toEqual({
      dotId: 'dot-1',
      dotName: 'Scout',
      threadId: 'thread-1',
      action,
      rationale: 'Bounce rate is above two percent.',
    });
  });

  it('runs the Dot permission check before calling Conduit', async () => {
    const fetchMock = ok({});
    vi.stubGlobal('fetch', fetchMock);
    const denied = tool('conduit_overview', () => {
      throw new Error('paused');
    });
    await expect(denied.execute?.({} as never)).rejects.toThrow('paused');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('surfaces Conduit errors instead of inventing results', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
        }),
      ),
    );
    await expect(
      tool('conduit_overview').execute?.({} as never),
    ).rejects.toThrow('Conduit rejected the request: Unauthorized');
  });
});
