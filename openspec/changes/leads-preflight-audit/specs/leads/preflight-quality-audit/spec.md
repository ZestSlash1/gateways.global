# Spec Delta

## Purpose

Classifies every row of an uploaded contact sheet into a hygiene category before import, so obviously undeliverable or already-suppressed addresses are visible and excludable up front instead of discovered as bounces mid-campaign.

## ADDED Requirements

### Requirement: Every uploaded row is classified into exactly one hygiene category
The system SHALL classify each parsed row into exactly one of: `valid`, `invalid-syntax`, `duplicate`, `likely-typo-domain`, `no-mail-server`, or `already-suppressed`. The system SHALL NOT silently drop, merge, or auto-correct a row without surfacing its category to the user.

#### Scenario: Row with a well-known typo'd domain
- **WHEN** an uploaded row's email domain is a small edit-distance away from a well-known provider domain (for example `gmial.com` vs `gmail.com`)
- **THEN** the row is classified `likely-typo-domain`, not silently corrected and not silently dropped

#### Scenario: Row whose domain has no mail server
- **WHEN** an uploaded row's email domain has no resolvable MX record and no fallback mail-accepting A/AAAA record
- **THEN** the row is classified `no-mail-server`

#### Scenario: Row already on the suppression list
- **WHEN** an uploaded row's email address already exists in the domain's suppression list at the time of upload
- **THEN** the row is classified `already-suppressed`, independent of whether it also passes syntax and domain checks

#### Scenario: Row that passes every check
- **WHEN** a row has valid syntax, a resolvable mail-accepting domain, is not a duplicate within the file, is not a typo-domain match, and is not on the suppression list
- **THEN** the row is classified `valid`

### Requirement: Domain-level checks run once per distinct domain, not once per row
The system SHALL resolve mail-server and typo-domain status once per distinct domain present in an uploaded sheet, reusing that result for every row sharing the domain, rather than re-checking the same domain per row.

#### Scenario: Many rows share one company domain
- **WHEN** an uploaded sheet contains 500 rows across 12 distinct domains
- **THEN** domain-level checks (MX resolution, typo matching) run at most 12 times, not 500

### Requirement: No live mailbox-existence probing against recipient mail servers
The system SHALL determine domain deliverability using DNS resolution only (MX and RFC 5321 fallback records). The system SHALL NOT perform live SMTP session probing (e.g. `RCPT TO`) against a recipient's mail server as part of this audit.

#### Scenario: Domain resolves but true mailbox existence is unknown
- **WHEN** a domain has a valid MX record but whether a specific mailbox on it actually exists cannot be determined without a live SMTP probe
- **THEN** the row is classified `valid` (or whatever other category applies from syntax/duplicate/suppression checks) rather than the system attempting an SMTP-level existence check

### Requirement: Preflight results are visible before import, not just counted
The system SHALL present the count and the underlying rows for every non-`valid` category to the user before any row becomes importable, and SHALL let the user choose whether to import `likely-typo-domain` and `already-suppressed` rows despite the flag (both are advisory, not hard-blocking) while `invalid-syntax`, `duplicate`, and `no-mail-server` rows are excluded from import by default.

#### Scenario: User reviews a flagged typo-domain row and imports it anyway
- **WHEN** a row is classified `likely-typo-domain` and the user explicitly chooses to include it
- **THEN** the row is imported despite the flag

#### Scenario: User does not override a no-mail-server row
- **WHEN** a row is classified `no-mail-server` and the user takes no explicit action to include it
- **THEN** the row is excluded from import by default

### Requirement: Every preflight audit run is recorded
The system SHALL record a summary of each preflight audit run (source filename, actor, per-category counts, timestamp) to the project's audit trail.

#### Scenario: Upload completes with mixed categories
- **WHEN** an upload produces a mix of valid, duplicate, and no-mail-server rows
- **THEN** an audit trail entry is created recording the filename, actor, and the count for each category
