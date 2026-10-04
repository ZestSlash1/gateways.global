# OpenDots agents in Conduit

[OpenDots](https://github.com/CopilotKit/OpenDots) runs beside Conduit on the
mail server. Its specialist "Dots" can read Conduit's dashboard data and
**propose** actions. An operator approves each proposal on `/agents` before
anything changes. Dots cannot send, resume, or delete anything.

## How it fits together

```
Operator browser ──> Conduit (Next.js, :3100 behind Caddy)
                      │  /agents page
                      │  /api/agents/opendots/*   operator-only proxy, allowlisted routes,
                      │                           adds OPENDOTS_OWNER_TOKEN server-side
                      │  /api/agents/proposals*   approval queue (approve = execute)
                      ▼
                  OpenDots app (Docker, 127.0.0.1:4310)
                      │  CopilotKit runtime + AG-UI ──> CopilotKit Intelligence (threads)
                      │  TanStack AI ──> api.anthropic.com/v1 (OpenAI-compatible) ──> Claude
                      │  conduit_* tools
                      ▼
                  Conduit /api/webhooks/agent-bridge/*     Bearer CONDUIT_AGENT_BRIDGE_TOKEN
                      overview (read-only) · proposals (insert pending only)
                      ▼
                  Supabase: agent_action_proposals, audit_log

Optional (WITH_COMPUTERS=1): OpenBot computer supervisor (127.0.0.1:4312 in dev,
internal network in production) starts one container per Dot.
```

| Port | Service | Binding |
|---|---|---|
| 3100 | Conduit (production) | existing systemd service |
| 3000 | Conduit (`npm run dev`) | local only |
| 4310 | OpenDots app/API | `127.0.0.1` only |
| 5173 | OpenDots Vite UI (`npm run dev`) | local only |
| 4311 | OpenDots read-only browser worker | not used (Parallel research instead) |
| 4312 | Computer supervisor | dev only; production uses the internal Docker network |

## What a Dot can do to Conduit

| Tool | Effect |
|---|---|
| `conduit_overview` | Reads campaigns (counts), mailbox warmup caps, the last 25 audit actions (no `detail`), and the pending proposal count. Lead and recipient data is never sent. |
| `conduit_list_proposals` | Reads the status of that Dot's own proposals. |
| `conduit_propose_action` | Inserts a **pending** proposal: `campaign_pause`, `suppression_add`, or `recommendation`. |

On `/agents`, **Approve** runs the action in Conduit. A campaign pause only
applies while the campaign is running. A suppression is an idempotent insert
into `suppression_list`. A recommendation is recorded only. Every create,
approve, reject, expiry, and failure goes to `audit_log`; Dots appear as
`agent:<name>`. Proposals expire after 72 hours. The move from pending to
decided is a conditional update, so a proposal runs at most once. The stored
payload is validated again before it runs. Dots get 20 proposals per hour, and
each operator gets 6 prompts per minute through Conduit.

The production server's Conduit has uncommitted changes of its own
(middleware, auth, layout), so this feature adds only new files there and edits
none. That's why the bridge sits under `/api/webhooks/` (already allowed
through by the middleware), why the rate limits live in the new routes, and why
`/agents` isn't linked in the server's navigation: open
https://mail.gateways.global/agents directly.

Not proxied through Conduit, on purpose: Dot permissions, computer
start/stop/actions, settings, and the AG-UI runtime. Manage those in the
OpenDots UI, which you open over an SSH tunnel with the owner token.

## Deploy to the server

The server has Docker Compose v2. `/opt/conduit-dashboard` is not git-linked,
so deploys run from a local checkout:

```bash
git fetch origin && git checkout feat/opendots-conduit-bridge
git submodule update --init services/opendots
bash scripts/opendots/deploy.sh                    # from Git Bash on Windows:
# & "C:\Program Files\Git\bin\bash.exe" scripts/opendots/deploy.sh
```

The first run builds the patched tree, ships it to `/opt/opendots`, creates
`/opt/opendots/.env` with random tokens, and stops. Add your two keys, then
run it again:

```bash
ssh -t gateways-global-mail nano /opt/opendots/.env
#   INTELLIGENCE_API_KEY=...   (CopilotKit Intelligence project key)
#   OPENAI_API_KEY=...         (your Anthropic API key; base URL and model are preset)
bash scripts/opendots/deploy.sh
```

The second run:
1. Checks that the server's copies of the Conduit files it replaces still
   match git, and aborts without changes if they don't.
2. Runs `docker compose -p conduit-opendots ... up -d app`.
3. Applies `supabase/migrations/20261003_agent_action_proposals.sql` through
   `/opt/supabase`.
4. Adds `OPENDOTS_URL`, `OPENDOTS_OWNER_TOKEN`, and `CONDUIT_AGENT_BRIDGE_TOKEN`
   to `/opt/conduit-dashboard/.env.local` without printing them.
5. Backs up and copies the Conduit files, then runs `npm run build`. It
   restarts `conduit-dashboard` only if the build succeeds, and restores the
   backup otherwise.
6. Calls the bridge from the server and from inside the OpenDots container.

It prints a rollback command. Backups go in `/root/*-backup-<stamp>.tgz`.

### Dot computers (optional)

```bash
WITH_COMPUTERS=1 bash scripts/opendots/deploy.sh
```

This builds the pinned OpenBot images (it needs GitHub access from the server)
and starts the supervisor. **The supervisor mounts `/var/run/docker.sock`**,
which gives it root-equivalent access to the host that also runs mailcow and
Supabase. Each computer gets 1 GiB of memory (`COMPUTER_MEMORY_BYTES`) on an
8 GB box. Consider installing gVisor and setting `COMPUTER_RUNTIME=runsc`.
Grant browser, file, or shell access per Dot in the OpenDots UI; it all starts
disabled.

## Local development

```bash
git submodule update --init services/opendots
scripts/opendots/prepare.sh        # builds services/.opendots-build, creates ops/opendots/.env
# fill INTELLIGENCE_API_KEY and OPENAI_API_KEY in ops/opendots/.env, then re-run prepare.sh
cd services/.opendots-build && npm ci && npm run build   # Node 24
HOST=127.0.0.1 CONDUIT_URL=http://127.0.0.1:3000 node --env-file=.env dist/server/server/index.js
```

In another shell, start Conduit with the matching values from
`ops/opendots/.env`:

```bash
OPENDOTS_URL=http://127.0.0.1:4310 OPENDOTS_OWNER_TOKEN=<OWNER_TOKEN> \
CONDUIT_AGENT_BRIDGE_TOKEN=<CONDUIT_AGENT_BRIDGE_TOKEN> npm run dev
```

Open http://localhost:3000/agents. For Dot computers locally, follow `services/opendots/docs/COMPUTERS.md`, using the host-run app
arrangement (supervisor on `127.0.0.1:4312`).

## Smoke test (after keys are in)

1. In the OpenDots UI, create a Dot named "Deliverability". Give it a Space and
   research permission. If computers are enabled, grant only Files and Shell.
2. On `/agents`, select the Dot and send: *"Read the Conduit overview. Summarise
   bounce rates per mailbox, save the summary as a page, and propose pausing any
   running campaign above 2% bounces."*
3. Expected:
   - the reply cites real numbers;
   - a new page appears under **Dot output pages**;
   - any pause shows up under **Approval queue**, not as an executed action;
   - `audit_log` gets `agent_proposal_created` from `agent:Deliverability`.
4. Reject or approve the proposal and check `/audit`.
5. With computers on, ask the Dot to write `notes/summary.md` in its workspace
   and `cat` it. The command runs inside the Dot's container, not on the host.

## Updating OpenDots

```bash
git -C services/opendots fetch && git -C services/opendots checkout <commit>
scripts/opendots/prepare.sh --tree-only   # fails loudly if the patch no longer applies
cd services/.opendots-build && npm ci && npm run typecheck && npm test
```

Then commit the submodule bump and redeploy. The upstream edits are limited to
`services/opendots-overlay/patches/0001-conduit-bridge.patch` (two imports, two
mount lines, one prompt sentence). The rest of the integration is new files.

## Tests

```bash
npx tsx --conditions=react-server --test src/lib/server/agent-bridge.test.ts \
  src/app/api/agents/agents-routes.test.ts src/middleware.test.ts
```

The OpenDots overlay tests (`services/opendots-overlay/tests`) run inside the
build tree with `npm test`.
