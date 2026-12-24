import 'server-only'

// Only download public rules. No list or domain from an upload leaves Dispatch.
let domains = new Set<string>()
let next = 0
let loading: Promise<void> | undefined
async function update() {
  next = Date.now() + 3600000
  try {
    const res = await fetch('https://raw.githubusercontent.com/disposable-email-domains/disposable-email-domains/master/disposable_email_blocklist.conf',
      { signal: AbortSignal.timeout(4000), redirect: 'error', cache: 'no-store' })
    if (!res.ok) throw new Error('Rule download failed')
    const raw = await res.text()
    if (raw.length > 8000000) throw new Error('Unexpected rule size')
    const rules = new Set(raw.toLowerCase().split(/\r?\n/).filter(x => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(x)))
    if (rules.size < 1000 || ['google.com','outlook.com','gmail.com','icloud.com','yahoo.com'].some(d => rules.has(d))) throw new Error('Invalid rules')
    domains = rules
    next = Date.now() + 86400000
  } catch {
    console.warn('[validator] Disposable domain update unavailable. Retaining existing rules.')
  }
}
export async function disposableRules() {
  if (process.env.NODE_ENV === 'production' && Date.now() >= next && !loading) loading = update().finally(() => { loading = undefined })
  await loading
  return domains
}
