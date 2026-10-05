import { describe, expect, it, vi } from 'vitest';
import {
  createModelFetch,
  loadModelSetup,
  modelCatalog,
  parseModelRef,
  shouldFallBack,
  usableForDots,
  type ModelChoice,
} from '../src/server/model-sources.js';

const GATEWAY = 'https://home.example.ts.net';
const env = {
  OPENDOTS_MODEL: 'omniroute::auto/best-free',
  OPENDOTS_FALLBACK_MODEL: 'bonsai::bonsai-2-27b',
  OMNIROUTE_BASE_URL: `${GATEWAY}/omniroute/v1/`,
  OMNIROUTE_API_KEY: 'chat-token',
  BONSAI_BASE_URL: `${GATEWAY}/v1`,
  BONSAI_API_KEY: 'chat-token',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

describe('model refs', () => {
  it('splits on the first "::" so ids keep their own colons and slashes', () => {
    expect(parseModelRef('omniroute::auto/best-free')).toEqual({
      source: 'omniroute',
      model: 'auto/best-free',
    });
    expect(parseModelRef('omniroute::auto/coding:free')?.model).toBe(
      'auto/coding:free',
    );
    expect(parseModelRef('omniroute::a::b')?.model).toBe('a::b');
  });
  it('rejects refs without a source or a model', () => {
    for (const value of ['auto/best-free', 'auto/coding:free', '::x', 'bonsai::'])
      expect(parseModelRef(value)).toBeNull();
  });
});

describe('model setup', () => {
  it('resolves the primary and fallback and trims trailing slashes', () => {
    const setup = loadModelSetup(env);
    expect(setup.missing).toEqual([]);
    expect(setup.primary).toMatchObject({
      ref: 'omniroute::auto/best-free',
      model: 'auto/best-free',
      source: { baseUrl: `${GATEWAY}/omniroute/v1`, apiKey: 'chat-token' },
    });
    expect(setup.fallback?.ref).toBe('bonsai::bonsai-2-27b');
    expect(setup.sources.map((source) => source.name)).toEqual([
      'omniroute',
      'bonsai',
    ]);
  });
  it('keeps the old OPENAI_* single-model setup working', () => {
    const setup = loadModelSetup({ OPENAI_API_KEY: 'k', OPENAI_MODEL: 'gpt-x' });
    expect(setup.missing).toEqual([]);
    expect(setup.primary).toMatchObject({
      ref: 'openai::gpt-x',
      source: { baseUrl: 'https://api.openai.com/v1' },
    });
    expect(setup.sources.map((source) => source.name)).toEqual(['openai']);
  });
  it('names what is missing, by env var', () => {
    expect(loadModelSetup({}).missing).toEqual(['OPENDOTS_MODEL']);
    expect(
      loadModelSetup({ ...env, OMNIROUTE_API_KEY: '' }).missing,
    ).toEqual(['OMNIROUTE_API_KEY']);
    expect(loadModelSetup({ OPENDOTS_MODEL: 'auto/best-free' }).missing[0]).toMatch(
      /^OPENDOTS_MODEL \(expected/,
    );
    expect(loadModelSetup({ OPENDOTS_MODEL: 'nope::x' }).missing[0]).toMatch(
      /^OPENDOTS_MODEL/,
    );
  });
  it('turns a broken fallback off with a warning instead of blocking setup', () => {
    const setup = loadModelSetup({ ...env, BONSAI_BASE_URL: '' });
    expect(setup.missing).toEqual([]);
    expect(setup.fallback).toBeUndefined();
    expect(setup.warnings.join(' ')).toMatch(/BONSAI_BASE_URL/);
  });
  it('parses a fallback chain with multiple models in priority order', () => {
    const setup = loadModelSetup({
      ...env,
      OPENAI_API_KEY: 'openai-key',
      OPENDOTS_FALLBACK_MODEL: 'bonsai::bonsai-2-27b,openai::gpt-4o-mini',
    });
    expect(setup.missing).toEqual([]);
    expect(setup.fallback?.ref).toBe('bonsai::bonsai-2-27b');
    expect(setup.fallbacks?.map((f) => f.ref)).toEqual([
      'bonsai::bonsai-2-27b',
      'openai::gpt-4o-mini',
    ]);
  });
  it('defaults the run timeout to 90 s and keeps it under the Conduit turn limit', () => {
    expect(loadModelSetup(env).runTimeoutMs).toBe(90_000);
    expect(loadModelSetup({ ...env, OPENDOTS_RUN_TIMEOUT_MS: '240000' }).runTimeoutMs).toBe(240_000);
    expect(loadModelSetup({ ...env, OPENDOTS_RUN_TIMEOUT_MS: '9999999' }).runTimeoutMs).toBe(280_000);
    expect(loadModelSetup({ ...env, OPENDOTS_RUN_TIMEOUT_MS: '5' }).runTimeoutMs).toBe(30_000);
    expect(loadModelSetup({ ...env, OPENDOTS_RUN_TIMEOUT_MS: 'soon' }).runTimeoutMs).toBe(90_000);
  });
});

describe('fallback policy', () => {
  it('falls back when the primary is unreachable, out of quota, or overloaded', () => {
    expect(shouldFallBack(undefined)).toBe(true);
    expect(shouldFallBack(429)).toBe(true);
    expect(shouldFallBack(502)).toBe(true);
    expect(shouldFallBack(503)).toBe(true);
  });
});

describe('model fetch', () => {
  const setup = loadModelSetup({ ...env, BONSAI_API_KEY: 'bonsai-key' });
  const primary = setup.primary as ModelChoice;
  const fallback = setup.fallback as ModelChoice;
  const chatUrl = `${primary.source.baseUrl}/chat/completions`;
  const body = JSON.stringify({
    model: 'auto/best-free',
    stream: true,
    max_completion_tokens: 2200,
    messages: [{ role: 'user', content: 'hi' }],
  });
  const request = (signal?: AbortSignal): RequestInit => ({
    method: 'POST',
    headers: { Authorization: 'Bearer from-sdk', 'Content-Type': 'application/json' },
    body,
    signal,
  });
  const sent = (mock: ReturnType<typeof vi.fn>, call: number) => {
    const [url, init] = mock.mock.calls[call] as [string, RequestInit];
    return {
      url,
      auth: new Headers(init.headers).get('authorization'),
      body: JSON.parse(String(init.body)),
    };
  };

  it('sends to the primary with its key and leaves a good response alone', async () => {
    const base = vi.fn().mockResolvedValue(json({ ok: true }));
    const response = await createModelFetch(primary, fallback, { fetch: base })(
      chatUrl,
      request(),
    );
    expect(response.status).toBe(200);
    expect(base).toHaveBeenCalledTimes(1);
    expect(sent(base, 0)).toMatchObject({
      url: chatUrl,
      auth: 'Bearer chat-token',
      body: { model: 'auto/best-free' },
    });
  });

  it('replays a 503 on the fallback: its URL, key, and model, same messages', async () => {
    const base = vi
      .fn()
      .mockResolvedValueOnce(json({ error: 'busy' }, 503))
      .mockResolvedValueOnce(json({ ok: true }));
    const log = vi.fn();
    const response = await createModelFetch(primary, fallback, { fetch: base, log })(
      chatUrl,
      request(),
    );
    expect(response.status).toBe(200);
    const second = sent(base, 1);
    expect(second.url).toBe(`${GATEWAY}/v1/chat/completions`);
    expect(second.auth).toBe('Bearer bonsai-key');
    expect(second.body).toEqual({ ...JSON.parse(body), model: 'bonsai-2-27b' });
    expect(log.mock.calls[0][0]).toMatch(/HTTP 503.*bonsai::bonsai-2-27b/);
  });

  it('falls back when the primary cannot be reached', async () => {
    const base = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(json({ ok: true }));
    const response = await createModelFetch(primary, fallback, {
      fetch: base,
      log: () => {},
    })(chatUrl, request());
    expect(response.status).toBe(200);
    expect(sent(base, 1).url).toBe(`${GATEWAY}/v1/chat/completions`);
  });

  it('falls back when the primary sends no headers in time', async () => {
    const base = vi
      .fn()
      .mockImplementationOnce(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) =>
            init.signal?.addEventListener('abort', () => reject(init.signal?.reason)),
          ),
      )
      .mockResolvedValueOnce(json({ ok: true }));
    const response = await createModelFetch(primary, fallback, {
      fetch: base,
      headersTimeoutMs: 20,
      log: () => {},
    })(chatUrl, request());
    expect(response.status).toBe(200);
    expect(base).toHaveBeenCalledTimes(2);
  });

  it('never falls back after the caller aborts', async () => {
    const controller = new AbortController();
    const base = vi.fn().mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) =>
          init.signal?.addEventListener('abort', () => reject(init.signal?.reason)),
        ),
    );
    const pending = createModelFetch(primary, fallback, { fetch: base })(
      chatUrl,
      request(controller.signal),
    );
    controller.abort(new Error('stopped by user'));
    await expect(pending).rejects.toThrow('stopped by user');
    expect(base).toHaveBeenCalledTimes(1);
  });

  it('returns the primary failure as is when no fallback is configured', async () => {
    const base = vi.fn().mockResolvedValue(json({ error: 'quota' }, 429));
    const response = await createModelFetch(primary, undefined, { fetch: base })(
      chatUrl,
      request(),
    );
    expect(response.status).toBe(429);
    expect(base).toHaveBeenCalledTimes(1);
  });

  it('replays across a chain of multiple fallbacks until one succeeds', async () => {
    const cloudFallback: ModelChoice = {
      ref: 'openai::gpt-4o-mini',
      source: { name: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: 'cloud-key' },
      model: 'gpt-4o-mini',
    };
    const base = vi
      .fn()
      .mockResolvedValueOnce(json({ error: 'home offline' }, 503)) // primary fails
      .mockResolvedValueOnce(json({ error: 'bonsai error' }, 502)) // fallback 1 fails
      .mockResolvedValueOnce(json({ ok: true, source: 'cloud' }, 200)); // fallback 2 succeeds
    const log = vi.fn();
    const response = await createModelFetch(primary, [fallback, cloudFallback], {
      fetch: base,
      log,
    })(chatUrl, request());
    expect(response.status).toBe(200);
    expect(base).toHaveBeenCalledTimes(3);
    const third = sent(base, 2);
    expect(third.url).toBe('https://api.openai.com/v1/chat/completions');
    expect(third.auth).toBe('Bearer cloud-key');
    expect(third.body).toEqual({ ...JSON.parse(body), model: 'gpt-4o-mini' });
    expect(log).toHaveBeenCalledTimes(2);
  });
});

describe('model catalog', () => {
  it('keeps tool-calling models and bare llama-server ids', () => {
    expect(usableForDots({ id: 'a', capabilities: { tool_calling: true } })).toBe(true);
    expect(usableForDots({ id: 'b', type: 'image', capabilities: { tool_calling: false } })).toBe(false);
    expect(usableForDots({ id: 'c', type: 'embedding' })).toBe(false);
    expect(usableForDots({ id: 'bonsai-2-27b' })).toBe(true);
  });

  it('merges every source, de-duplicates, and reports a source that is down', async () => {
    const setup = loadModelSetup(env);
    const base = vi.fn(async (url: string) => {
      if (url.includes('/omniroute/'))
        return json({
          data: [
            { id: 'auto/best-free', capabilities: { tool_calling: true }, context_length: 1048576 },
            { id: 'auto/best-free', capabilities: { tool_calling: true } },
            { id: 'aihorde/SDXL 1.0', type: 'image', capabilities: { tool_calling: false } },
            { id: 'gemini/gemini-embedding-001', type: 'embedding', capabilities: { tool_calling: false } },
          ],
        });
      throw new TypeError('fetch failed');
    });
    const catalog = await modelCatalog(setup, base as typeof fetch);
    expect(catalog.models).toEqual([
      {
        ref: 'omniroute::auto/best-free',
        source: 'omniroute',
        id: 'auto/best-free',
        contextLength: 1048576,
        isPaid: false,
      },
    ]);
    expect(catalog.sources).toEqual([
      { name: 'omniroute', ok: true, count: 1 },
      { name: 'bonsai', ok: false, count: 0, error: 'fetch failed' },
    ]);
  });
});
