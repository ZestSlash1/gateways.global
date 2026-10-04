// Model sources (gateways.global overlay, not part of upstream OpenDots).
// Dots speak OpenAI chat-completions to one primary model. When the primary
// fails before it starts answering, the same request is retried once on an
// optional fallback model, so a run never switches models mid-reply.
//
// A model is "<source>::<model id>", e.g. "omniroute::auto/best-free". Ids can
// contain ":" and "/", so the separator is "::" (as in aro's lib/modelRef.ts).
//
//   OPENDOTS_MODEL            primary model
//   OPENDOTS_FALLBACK_MODEL   optional fallback model
//   OMNIROUTE_BASE_URL / OMNIROUTE_API_KEY, BONSAI_BASE_URL / BONSAI_API_KEY
//   OPENAI_BASE_URL / OPENAI_API_KEY   the "openai" source. With no OPENDOTS_MODEL,
//                                      OPENAI_MODEL keeps the old single-model setup.
//   OPENDOTS_RUN_TIMEOUT_MS   longest a Dot run may take (upstream: 90 s)

export const SOURCE_NAMES = ['omniroute', 'bonsai', 'openai'] as const;
export type SourceName = (typeof SOURCE_NAMES)[number];

export interface ModelSource {
  name: SourceName;
  baseUrl: string;
  apiKey: string;
}
export interface ModelChoice {
  ref: string;
  source: ModelSource;
  model: string;
}
export interface ModelSetup {
  primary?: ModelChoice;
  fallback?: ModelChoice;
  fallbacks: ModelChoice[];
  /** Every fully configured source, for the model catalog. */
  sources: ModelSource[];
  /** Env vars setup still needs; empty when the primary model is usable. */
  missing: string[];
  warnings: string[];
  runTimeoutMs: number;
}

type Env = Record<string, string | undefined>;
const SEP = '::';
const DEFAULT_RUN_TIMEOUT_MS = 90_000;
// Conduit's /api/conduit/turn gives up after 5 minutes; a run must end first.
const MAX_RUN_TIMEOUT_MS = 280_000;

export function parseModelRef(
  value: string,
): { source: string; model: string } | null {
  const at = value.indexOf(SEP);
  if (at <= 0 || at + SEP.length >= value.length) return null;
  return { source: value.slice(0, at), model: value.slice(at + SEP.length) };
}

function isSourceName(value: string): value is SourceName {
  return (SOURCE_NAMES as readonly string[]).includes(value);
}

function readSource(
  name: SourceName,
  env: Env,
): { source?: ModelSource; missing: string[] } {
  const prefix = name.toUpperCase();
  const baseUrl =
    env[`${prefix}_BASE_URL`]?.trim() ||
    (name === 'openai' ? 'https://api.openai.com/v1' : '');
  const apiKey = env[`${prefix}_API_KEY`]?.trim() ?? '';
  const missing = [
    !baseUrl && `${prefix}_BASE_URL`,
    !apiKey && `${prefix}_API_KEY`,
  ].filter((item): item is string => !!item);
  if (missing.length) return { missing };
  return {
    source: { name, baseUrl: baseUrl.replace(/\/+$/, ''), apiKey },
    missing,
  };
}

function choose(
  variable: string,
  value: string,
  env: Env,
  missing: string[],
): ModelChoice | undefined {
  const ref = parseModelRef(value);
  if (!ref || !isSourceName(ref.source)) {
    missing.push(
      `${variable} (expected ${SOURCE_NAMES.join('|')}${SEP}<model id>)`,
    );
    return undefined;
  }
  const { source, missing: needed } = readSource(ref.source, env);
  missing.push(...needed);
  return source && { ref: `${source.name}${SEP}${ref.model}`, source, model: ref.model };
}

export function loadModelSetup(env: Env = process.env): ModelSetup {
  const missing: string[] = [];
  const warnings: string[] = [];
  const primaryValue = env.OPENDOTS_MODEL?.trim();
  const legacyModel = env.OPENAI_MODEL?.trim();
  const primary = primaryValue
    ? choose('OPENDOTS_MODEL', primaryValue, env, missing)
    : legacyModel
      ? choose('OPENAI_MODEL', `openai${SEP}${legacyModel}`, env, missing)
      : (missing.push('OPENDOTS_MODEL'), undefined);

  // A broken fallback must not block the primary, so it only warns.
  const fallbacks: ModelChoice[] = [];
  const fallbackValue = env.OPENDOTS_FALLBACK_MODEL?.trim();
  if (fallbackValue) {
    const tokens = fallbackValue.split(',').map((item) => item.trim()).filter(Boolean);
    for (const token of tokens) {
      const problems: string[] = [];
      const choice = choose('OPENDOTS_FALLBACK_MODEL', token, env, problems);
      if (problems.length)
        warnings.push(`fallback model "${token}" is off; set ${problems.join(', ')}.`);
      else if (choice)
        fallbacks.push(choice);
    }
  }
  const fallback = fallbacks[0];

  const requested = Number(env.OPENDOTS_RUN_TIMEOUT_MS);
  const runTimeoutMs =
    Number.isFinite(requested) && requested > 0
      ? Math.min(Math.max(requested, 30_000), MAX_RUN_TIMEOUT_MS)
      : DEFAULT_RUN_TIMEOUT_MS;

  const sources = SOURCE_NAMES.map((name) => readSource(name, env).source).filter(
    (source): source is ModelSource =>
      !!source && (source.name !== 'openai' || !!env.OPENAI_API_KEY?.trim()),
  );
  return { primary, fallback, fallbacks, sources, missing, warnings, runTimeoutMs };
}

/** A model ref on one of the configured sources, or undefined. */
export function resolveRef(
  setup: Pick<ModelSetup, 'sources'>,
  value: string,
): ModelChoice | undefined {
  const ref = parseModelRef(value.trim());
  const source = ref && setup.sources.find((item) => item.name === ref.source);
  return source && ref
    ? { ref: `${source.name}${SEP}${ref.model}`, source, model: ref.model }
    : undefined;
}

/**
 * Whether a failed primary request should be retried on the fallback model.
 * Called only for failures: an HTTP error status, or undefined when no
 * response came back at all (unreachable, connection reset, or no headers
 * within the timeout). A request the caller aborted never gets here.
 */
export function shouldFallBack(status: number | undefined): boolean {
  // Unreachable, timed out, out of quota, or the provider broke: try the other
  // model. Other 4xx are request or config problems (bad token, bad body) that
  // the fallback, behind the same gateway and token, would hit too.
  if (status === undefined) return true;
  return status === 408 || status === 429 || status >= 500;
}

export interface ModelFetchOptions {
  fetch?: typeof fetch;
  /** How long the primary has to send response headers before the fallback takes over. */
  headersTimeoutMs?: number;
  log?: (message: string) => void;
}

/**
 * A fetch for the OpenAI client that sends to the primary model and, on a
 * failure shouldFallBack() accepts, replays the request on the fallback model
 * (its base URL, its key, its model id). The caller's abort signal is honoured
 * throughout; the headers timeout stops once a response starts streaming.
 */
export function createModelFetch(
  primary: ModelChoice,
  fallbackOrFallbacks?: ModelChoice | ModelChoice[],
  options: ModelFetchOptions = {},
): typeof fetch {
  const base = options.fetch ?? fetch;
  const log = options.log ?? ((message: string) => console.warn(message));
  const headersTimeoutMs = options.headersTimeoutMs ?? 30_000;
  const fallbacks = Array.isArray(fallbackOrFallbacks)
    ? fallbackOrFallbacks
    : fallbackOrFallbacks
      ? [fallbackOrFallbacks]
      : [];

  const send = async (
    choice: ModelChoice,
    url: string,
    init: RequestInit | undefined,
    body: RequestInit['body'],
    timeoutMs?: number,
  ) => {
    const headers = new Headers(init?.headers);
    headers.set('authorization', `Bearer ${choice.source.apiKey}`);
    const controller = new AbortController();
    const caller = init?.signal;
    if (caller?.aborted) controller.abort(caller.reason);
    else
      caller?.addEventListener('abort', () => controller.abort(caller.reason), {
        once: true,
      });
    const timer = timeoutMs
      ? setTimeout(
          () =>
            controller.abort(
              new Error(`${choice.ref} sent no response within ${timeoutMs} ms.`),
            ),
          timeoutMs,
        )
      : undefined;
    try {
      return await base(url, { ...init, headers, body, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  };

  const getReplayBody = (modelId: string, init?: RequestInit): string | undefined => {
    if (typeof init?.body !== 'string') return undefined;
    try {
      const json = JSON.parse(init.body) as Record<string, unknown>;
      if (typeof json.model === 'string')
        return JSON.stringify({ ...json, model: modelId });
    } catch {
      // Not JSON
    }
    return undefined;
  };

  return async (input, init) => {
    const url =
      typeof input === 'string' || input instanceof URL ? String(input) : null;
    const isReplayable =
      fallbacks.length > 0 &&
      !!url &&
      url.startsWith(primary.source.baseUrl) &&
      typeof init?.body === 'string';

    if (!url || !isReplayable)
      return url ? send(primary, url, init, init?.body) : base(input, init);

    let status: number | undefined;
    try {
      const response = await send(primary, url, init, init?.body, headersTimeoutMs);
      if (response.ok || !shouldFallBack(response.status)) return response;
      status = response.status;
      await response.body?.cancel().catch(() => {});
    } catch (error) {
      if (init?.signal?.aborted || !shouldFallBack(undefined)) throw error;
    }

    for (let i = 0; i < fallbacks.length; i++) {
      const fb = fallbacks[i];
      const isLast = i === fallbacks.length - 1;
      log(
        `OpenDots model: ${primary.ref} ${status ? `returned HTTP ${status}` : 'did not answer'}; retrying on ${fb.ref}.`,
      );
      const replay = getReplayBody(fb.model, init);
      const target = fb.source.baseUrl + url.slice(primary.source.baseUrl.length);

      if (isLast) {
        return send(fb, target, init, replay);
      }

      try {
        const fbResponse = await send(fb, target, init, replay, headersTimeoutMs);
        if (fbResponse.ok || !shouldFallBack(fbResponse.status)) return fbResponse;
        status = fbResponse.status;
        await fbResponse.body?.cancel().catch(() => {});
      } catch (error) {
        if (init?.signal?.aborted || !shouldFallBack(undefined)) throw error;
        status = undefined;
      }
    }

    return send(primary, url, init, init?.body);
  };
}

export interface CatalogModel {
  ref: string;
  source: SourceName;
  id: string;
  contextLength?: number;
  isPaid?: boolean;
}
export interface CatalogSource {
  name: SourceName;
  ok: boolean;
  count: number;
  error?: string;
}

interface ListedModel {
  id?: unknown;
  type?: unknown;
  capabilities?: unknown;
  context_length?: unknown;
  pricing?: { input?: unknown; output?: unknown };
}

/**
 * Models a Dot can use. OmniRoute describes each model: keep those that call
 * tools (drops its image, video, and embedding models). llama-server lists
 * bare ids with no metadata, so an id without any description is kept.
 */
export function usableForDots(model: ListedModel): boolean {
  const caps = model.capabilities;
  if (caps && typeof caps === 'object')
    return (caps as { tool_calling?: unknown }).tool_calling === true;
  return model.type == null;
}

/** Every source's models, merged and de-duplicated. Never throws: a source that is down is reported, not fatal. */
export async function modelCatalog(
  setup: Pick<ModelSetup, 'sources'>,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 4000,
): Promise<{ models: CatalogModel[]; sources: CatalogSource[] }> {
  const results = await Promise.all(
    setup.sources.map(async (source) => {
      try {
        const response = await fetchImpl(`${source.baseUrl}/models`, {
          headers: { authorization: `Bearer ${source.apiKey}` },
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!response.ok) {
          await response.body?.cancel().catch(() => {});
          return { source, models: [], error: `HTTP ${response.status}` };
        }
        const body = (await response.json()) as { data?: ListedModel[] };
        const seen = new Set<string>();
        const models: CatalogModel[] = [];
        for (const item of Array.isArray(body.data) ? body.data : []) {
          if (typeof item.id !== 'string' || seen.has(item.id) || !usableForDots(item))
            continue;
          seen.add(item.id);
          const pricing = item.pricing;
          const hasPositivePricing =
            pricing != null &&
            (Number(pricing.input) > 0 || Number(pricing.output) > 0);
          const isPaid =
            source.name === 'omniroute'
              ? !item.id.includes('free') || Boolean(hasPositivePricing)
              : source.name === 'openai';

          models.push({
            ref: `${source.name}${SEP}${item.id}`,
            source: source.name,
            id: item.id,
            ...(typeof item.context_length === 'number'
              ? { contextLength: item.context_length }
              : {}),
            isPaid,
          });
        }
        return { source, models };
      } catch (error) {
        return {
          source,
          models: [],
          error: error instanceof Error ? error.message : 'unreachable',
        };
      }
    }),
  );
  return {
    models: results.flatMap((result) => result.models),
    sources: results.map(({ source, models, error }) => ({
      name: source.name,
      ok: !error,
      count: models.length,
      ...(error ? { error } : {}),
    })),
  };
}
