/**
 * Test-only `mock*` request options (forced DKIM/DMARC/PTR/template passes,
 * simulated bounce-guard campaigns) let automated tests bypass real DNS and
 * data. On a live server a caller must never be able to fake a passing
 * deliverability check, so these keys are dropped in production.
 */
export function stripMockOptions<T extends object>(options: T): T {
  if (process.env.NODE_ENV !== 'production') return options
  const clean = { ...options } as Record<string, unknown>
  for (const key of Object.keys(clean)) {
    if (key.startsWith('mock')) delete clean[key]
  }
  return clean as T
}
