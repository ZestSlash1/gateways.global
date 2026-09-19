# Spec Delta

## Purpose

Defines how sender-reputation data shown to a visitor (a `viewer`-role user on `/visitor`) must be scoped to only the mailboxes and sending IPs actually used by that visitor's own active campaign(s), never the full sending fleet.

## ADDED Requirements

### Requirement: Visitor blacklist status is scoped to the campaign's own sending IP(s)
The system SHALL compute a visitor's reputation `ipListed`/`hasActiveBlacklist` status from only the sending IP(s) used by the mailbox(es) sending that visitor's active campaign(s). It SHALL NOT report a listing triggered solely by a sending IP outside that scope.

#### Scenario: Unrelated fleet IP is listed, campaign's own IP is clean
- **WHEN** the visitor's active campaign sends only through mailboxes whose sending IP is clean on every DNSBL/RBL, and a different sending IP elsewhere in the fleet (used by no mailbox on this campaign) is listed
- **THEN** the visitor's reputation summary reports `ipListed: false` and `hasActiveBlacklist: false`

#### Scenario: Campaign's own sending IP is listed
- **WHEN** a sending IP used by one of the visitor's active campaign's mailboxes is listed on any DNSBL/RBL
- **THEN** the visitor's reputation summary reports `ipListed: true` and `hasActiveBlacklist: true`

### Requirement: Unresolvable sending IP falls back to fleet-wide status, never false-clean
The system SHALL fall back to fleet-wide blacklist status only when the campaign's mailboxes cannot be resolved to specific sending IP(s) (for example, no `sending_ip_id` is configured, or the sending-IP data source is unavailable). It SHALL NOT silently report `ipListed: false` in that case merely because scoping could not be determined.

#### Scenario: Mailbox has no configured sending IP
- **WHEN** a campaign's mailbox has no `sending_ip_id` set and the fleet has at least one listed IP
- **THEN** the visitor's reputation summary reports `ipListed: true` (fleet-wide fallback), not `ipListed: false`

### Requirement: Bounce rate and score scoping is unchanged
The system SHALL continue to compute a visitor's `bounceRatePercent` and `score` from only the mailboxes sending that visitor's active campaign(s), matching existing behavior.

#### Scenario: Campaign uses a subset of the fleet's mailboxes
- **WHEN** a visitor's active campaign sends through 2 of the fleet's 5 mailboxes
- **THEN** `bounceRatePercent` and `score` are computed from only those 2 mailboxes' send history, not all 5
