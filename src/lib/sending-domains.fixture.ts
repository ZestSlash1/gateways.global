import { _setSendingDomainsForTesting } from './warmup-guard'
import type { SendingDomainRecord } from './domain-ramp'

const base = {
  daily_cap: 144,
  ceiling_cap: 300,
  consecutive_clean_days: 0,
  aging_days: 7,
  aging_started_at: '2026-09-23T00:00:00Z',
  approved_at: '2026-09-23T00:00:00Z',
  last_advanced_on: null,
}

/** Test-only: the sending_domains registry as seeded by 20261003_sending_domains.sql (with .com ramping). */
export function seedSendingDomainsForTesting(overrides: Partial<Record<string, Partial<SendingDomainRecord>>> = {}) {
  const rows: SendingDomainRecord[] = [
    { ...base, domain: 'gateways.global', state: 'resting', daily_cap: 0 },
    { ...base, domain: 'getgatewaysglobal.com', state: 'ramping' },
    { ...base, domain: 'getgatewaysglobal.net', state: 'ramping' },
  ]
  _setSendingDomainsForTesting(rows.map((r) => ({ ...r, ...overrides[r.domain] })))
}
