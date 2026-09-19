# Design

## Context

See `proposal.md` - Why. The current importer (`src/lib/csv-importer.ts`) is a pure, synchronous, client-side function: it takes file bytes and returns a `ParseResult` with no network calls. Domain-level checks (MX resolution, suppression lookup) require a server round-trip, since DNS resolution and the suppression table aren't available in the browser. This changes the upload flow from a single client-side parse into parse-then-server-audit.

## Goals / Non-Goals

**Goals:**
- Catch undeliverable and already-suppressed rows before a list can be imported, without adding a new external dependency.
- Keep domain-level checks fast enough for a several-thousand-row upload by checking each distinct domain once (see spec: "Domain-level checks run once per distinct domain").
- Give the user visibility and a choice on advisory flags (typo, suppressed), not a silent auto-drop.

**Non-Goals:**
- Real-time SMTP mailbox-existence verification (`RCPT TO` probing) — see proposal's explicit rationale (sending-IP reputation risk, catch-all false positives, provider rate-limiting). If wanted later, it's a separate opt-in change, not part of this one.
- Third-party email-verification API integration (e.g. ZeroBounce, NeverBounce) — would add both a new paid dependency and a third party receiving the full lead list; not ruled out forever, but out of scope here since DNS-only gets the highest-value catch (dead domains, typos) without either cost.
- Re-validating already-imported leads already in `leads_store` — this covers the upload/import path only.

## Decisions

**MX resolution via Node's built-in `dns.promises.resolveMx`, server-side, with a short-TTL in-memory cache keyed by domain.**
Why: `src/lib/blacklist-check.ts` already resolves DNS this way (`resolve4Safely` pattern) — reusing the same approach keeps this consistent with existing code rather than introducing a second DNS strategy. A domain with an empty MX result is checked for the RFC 5321 fallback (attempt A/AAAA as implicit mail-acceptor) before being marked `no-mail-server`, since some smaller domains skip MX and rely on the fallback. Cache TTL should be short (e.g. 10 minutes, matching `blacklist-check.ts`'s existing `CACHE_TTL_MS`) — long enough to dedupe within one upload's checks, short enough that a domain's mail server coming back online isn't stuck "dead" for the reviewer.
Alternative considered: a third-party bulk-verification API. Rejected for this change per Non-Goals above (cost + third-party data exposure); DNS-only is the non-invasive default this project's own `blacklist-check.ts` already established a precedent for.

**Typo-domain detection: fixed small reference list of well-known providers (gmail.com, yahoo.com, outlook.com, hotmail.com, icloud.com, aol.com, and a handful of others) + edit-distance threshold (Damerau-Levenshtein, distance ≤ 2), not a full internet domain-popularity dataset.**
Why: the goal is catching obvious fat-finger typos of the handful of providers that make up the overwhelming majority of consumer inboxes, not building a general domain-reputation system. A fixed list is auditable, has zero false-positive risk against legitimate smaller/business domains (an edit-distance check against a large dynamic dataset risks flagging real small-business domains as "typos" of unrelated popular ones), and needs no external data source or dependency.
Alternative considered: comparing every domain against every other domain seen in the same upload (catches internal typos of a client's own company domain, e.g. `acme.com` vs `acem.com` repeated across a list). Deferred to Open Questions below — useful but changes the algorithm's shape (pairwise within-file comparison vs. fixed-reference lookup) and wasn't asked for.

**Server endpoint, not purely client-side.**
The existing `parseContactsFile` stays client-side (parsing raw file bytes doesn't need the server). Domain-level checks (MX + suppression) become a new server round-trip: the client parses and does syntax/dedup locally as today, then POSTs the resulting distinct-domain list (not full rows, to keep the payload small) to a new endpoint that returns per-domain status, and the client re-merges that back onto its row list to produce final categories. This avoids sending the full contact list to the server just to check domains, and keeps MX resolution (which must run server-side) separate from row-level logic (which can stay client-side, matching the existing architecture).

## Risks / Trade-offs

- **[Risk] A domain with a temporarily-down DNS resolver or transient network blip gets wrongly marked `no-mail-server`.** → Mitigation: on a DNS lookup error (not NXDOMAIN/empty-result, but a timeout or resolver error), classify as `valid` rather than `no-mail-server` — same fail-open posture `blacklist-check.ts` already uses for its own DNS failures ("Safe fallback... without breaking"). A transient error should never silently exclude a real lead.
- **[Risk] Typo-domain false positives on a legitimate domain that happens to be edit-distance-2 from a popular provider (rare but possible).** → Mitigation: this category is advisory only (per spec, user can include it anyway), never auto-excluded like `no-mail-server` is by default.
- **[Trade-off] DNS-only checking will not catch a syntactically-valid, MX-resolvable, non-typo address that is simply a dead mailbox on a live domain (the most common real-world bounce cause) — the same limitation the existing "Inbox Placement" seed-test work already carries for a different reason.** → Accepted for this change; this catches the cheap, obvious cases (dead domains, typos, already-suppressed) that this project's most recent bounce incident actually involved, per proposal's Why, without taking on SMTP-probing risk.

## Migration Plan

No data migration. New `audit_log` row type is additive (existing rows unaffected). Deploy is the standard path for this project: merge to `main`, then the manual VPS sync (scp + `npm run build` + systemd restart) — this is not live until that deploy step runs, per this project's established deployment model.

## Open Questions

- Should typo-detection also compare domains *within* the same uploaded file against each other (catching a client's own company domain typo'd across many rows), not just against the fixed popular-provider list? Deferrable — doesn't change this change's spec, approach, or task breakdown; can be a follow-up change if the fixed-list version turns out to miss real cases in practice.
