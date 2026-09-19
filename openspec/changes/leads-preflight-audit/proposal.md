# Proposal

## Why

A recent blast triggered the bounce-guard circuit breaker because a meaningful share of an uploaded lead sheet turned out to be undeliverable. Today's upload path (`src/lib/csv-importer.ts`, surfaced in `CsvUploadModal.tsx`) only checks two things: regex syntax (`user@domain.tld` shape) and duplicates within the file — it does not catch typo'd domains (`gmial.com`, `yaho0.com`), domains with no mail server at all, or addresses already on the suppression list. The modal's own copy already promises "pre-flight hygiene" that the code doesn't yet deliver. Bounces cost sending-IP reputation and can trip the bounce-guard mid-campaign; catching bad rows before a list is ever queued is cheaper than discovering them mid-send.

## What Changes

- Add a domain-level "grammatical outlier" pass: flag addresses whose domain is a likely typo of a popular provider (edit-distance match against a small known-domain list — `gmail.com`, `yahoo.com`, `outlook.com`, `hotmail.com`, etc.), without auto-rejecting them — a human decides.
- Add a domain "activity" pass: resolve MX records (via Node's built-in `dns` module, same approach already used in `src/lib/blacklist-check.ts` — no new dependency) for every distinct domain in the sheet, once per domain, and flag any domain with no resolvable MX (and no fallback A/AAAA record accepting mail per RFC 5321 fallback rules) as "no mail server found" — these are addresses that cannot possibly receive mail, not addresses that merely look risky.
  - **Explicitly not included**: live SMTP `RCPT TO` verification against each recipient's mail server. That would mean this app's own IP probing thousands of third-party mail servers before ever sending a real message — many providers rate-limit or blocklist probing traffic outright, catch-all domains make a "mailbox exists" answer unreliable anyway, and doing this at scale is itself a sending-reputation risk for the exact IPs this platform is trying to warm up. MX-resolvability is the honest, non-invasive signal available without that risk. If real-time verification is wanted later, that's a distinct, opt-in change (see design.md's Open Questions).
- Cross-check the uploaded list against the existing suppression list (`src/lib/suppression.ts`) at upload time, not just at send time — so "23 of these are already suppressed" is visible before import, not discovered later.
- Extend the upload modal's results to show every category (Valid / Likely Typo / No Mail Server / Duplicate / Already Suppressed) instead of just three, and let the user choose to import or exclude the flagged-but-not-invalid rows (typo and suppressed) rather than only a binary valid/invalid split.
- Record a preflight summary (counts per category, filename, actor, timestamp) to the existing `audit_log` table, matching the project's existing audit-trail pattern for blast triggers and suppression events.

## Capabilities

### New Capabilities
- `leads/preflight-quality-audit`: Given an uploaded contact sheet, the system must classify every row into exactly one hygiene category (valid / invalid-syntax / duplicate / likely-typo-domain / no-mail-server / already-suppressed) before it is available for import, and must not silently drop or auto-correct any row.

## Impact

- `src/lib/csv-importer.ts`: extend `ContactRecord`/`ParseResult` with the new categories; the core per-row classification logic changes from binary valid/invalid to a category enum.
- New `src/lib/server/domain-mx-check.ts` (or similar): MX resolution with an in-memory/short-TTL cache keyed by domain, since many rows in a real list share company/provider domains — avoid re-resolving the same domain hundreds of times per upload.
- New typo-domain detection helper (small, no new dependency — edit distance is ~20 lines, not worth pulling in a library for a fixed short list of popular domains).
- `src/components/leads/CsvUploadModal.tsx`: results grid grows from 3 categories to up to 6; add per-category expand/export of the affected rows (matching the existing "view/export excluded list" pattern noted for suppression elsewhere in this project).
- `src/lib/suppression.ts` / `suppression-client.ts`: reused as-is for the cross-check — no changes expected there.
- `audit_log` table (already exists per the 2026-09-12 enforcement migration): new `action: 'leads_preflight_audit'` row type.
