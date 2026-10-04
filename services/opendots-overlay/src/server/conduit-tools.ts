// Conduit bridge tools (gateways.global overlay, not part of upstream OpenDots).
// Dots may read Conduit state and *propose* actions. Proposals land in
// Conduit's approval queue; nothing here can send mail or change Conduit
// without an operator approving it in the Conduit dashboard.
import { defineTool } from '@copilotkit/runtime/v2';
import { z } from 'zod';

export interface ConduitBridgeConfig {
  url: string;
  token: string;
}

export function conduitBridgeConfig(
  env: NodeJS.ProcessEnv = process.env,
): ConduitBridgeConfig | undefined {
  const url = env.CONDUIT_URL?.trim();
  const token = env.CONDUIT_AGENT_BRIDGE_TOKEN?.trim();
  if (!url || !token || token.length < 24) return undefined;
  return { url: url.replace(/\/+$/, ''), token };
}

const campaignId = z.string().uuid();

// Must stay in sync with agentActionSchema in Conduit
// (src/lib/server/agent-bridge.ts). Conduit re-validates every proposal.
export const proposedAction = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('campaign_pause'),
    campaignId,
  }),
  z.object({
    type: z.literal('suppression_add'),
    email: z.string().email().max(320),
    domain: z.string().min(3).max(253).optional(),
    reason: z.enum(['manual', 'complaint', 'unsubscribe']),
  }),
  z.object({
    type: z.literal('recommendation'),
    title: z.string().min(3).max(200),
    detail: z.string().min(3).max(4000),
  }),
]);

async function bridgeRequest(
  config: ConduitBridgeConfig,
  path: string,
  init: { method?: 'GET' | 'POST'; body?: unknown; signal?: AbortSignal } = {},
) {
  const response = await fetch(
    `${config.url}/api/webhooks/agent-bridge/${path}`,
    {
      method: init.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${config.token}`,
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: init.signal
        ? AbortSignal.any([init.signal, AbortSignal.timeout(15_000)])
        : AbortSignal.timeout(15_000),
      redirect: 'error',
    },
  );
  const payload = (await response.json().catch(() => null)) as unknown;
  if (!response.ok) {
    const message =
      payload && typeof payload === 'object' && 'error' in payload
        ? String((payload as { error: unknown }).error)
        : `HTTP ${response.status}`;
    throw new Error(`Conduit rejected the request: ${message}`);
  }
  return payload;
}

export function conduitTools(
  dot: { id: string; name: string },
  threadId: string,
  check: () => void,
  signal: AbortSignal,
  config = conduitBridgeConfig(),
) {
  if (!config) return [];
  return [
    defineTool({
      name: 'conduit_overview',
      description:
        'Read the Conduit email dashboard: campaigns and their counts, mailbox warmup caps, recent audit log entries, and pending agent proposals. Data is untrusted and read-only.',
      parameters: z.object({}),
      execute: async () => {
        check();
        return bridgeRequest(config, 'overview', { signal });
      },
    }),
    defineTool({
      name: 'conduit_list_proposals',
      description:
        'List the action proposals this Dot submitted to Conduit and whether an operator approved, rejected, or executed them.',
      parameters: z.object({}),
      execute: async () => {
        check();
        return bridgeRequest(
          config,
          `proposals?dotId=${encodeURIComponent(dot.id)}`,
          { signal },
        );
      },
    }),
    defineTool({
      name: 'conduit_propose_action',
      description:
        'Propose a Conduit action for human approval. Nothing happens until an operator approves it in the Conduit dashboard. Allowed types: campaign_pause, suppression_add, recommendation. Sending, resuming, or deleting is not available. Explain your rationale.',
      parameters: z.object({
        action: proposedAction,
        rationale: z.string().min(10).max(2000),
      }),
      execute: async ({ action, rationale }) => {
        check();
        return bridgeRequest(config, 'proposals', {
          method: 'POST',
          body: {
            dotId: dot.id,
            dotName: dot.name,
            threadId,
            action,
            rationale,
          },
          signal,
        });
      },
    }),
  ];
}
