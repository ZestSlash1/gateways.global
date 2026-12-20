// Pure logic for the n8n "Domain Onboarding" workflows. build.py copies each
// function into the n8n Code node that needs it, so keep every function
// self-contained: no imports, no references to other top-level names except
// the ones listed in its "uses:" comment. Unit tests: lib.test.js.

// The onboarding checklist, in the order the runner works through it.
const ONBOARDING_STEPS = [
  'mailcow_domain', // domain + 2048-bit DKIM key + postmaster@/abuse@ aliases (Conduit POST /api/domains)
  'blocklist_check', // Spamhaus DBL / SURBL etc. (Conduit GET /api/domains) -- a listed domain stops here
  'auto_renew', // Porkbun auto-renew on (non-blocking)
  'url_forward', // apex + www -> redirectTo (301), replaces Porkbun parking
  'dns_publish', // MX, SPF, DKIM, DMARC, links A at Porkbun; parking/conflicting records removed
  'mailboxes', // person-named mailboxes (Conduit POST /api/mailboxes/create)
  'dns_verify', // public DNS matches what mailcow signs with (Conduit GET /api/domains)
  'link_host', // https://links.<domain> answers (Caddy on-demand certificate) -> link_host_ready
  'finish', // sending_domains.state -> 'aging'
]

/** Porkbun domains that should start onboarding. */
function findNewDomains(porkbunDomains, knownDomains, onboardSince) {
  const known = new Set(knownDomains.map((d) => String(d).toLowerCase()))
  return (porkbunDomains || [])
    .filter((d) => d && d.status === 'ACTIVE')
    .filter((d) => String(d.createDate || '').slice(0, 10) >= onboardSince)
    .map((d) => ({ domain: String(d.domain).toLowerCase(), createDate: d.createDate, apiAccess: Number(d.apiAccess) === 1 }))
    .filter((d) => !known.has(d.domain))
}

/** Minutes to wait before retrying a step that has failed `attempts` times. */
function retryDelayMinutes(attempts) {
  return Math.min(60, 5 * Math.max(0, attempts))
}

/**
 * The one (domain, step) to work on this run, or null.
 * uses: ONBOARDING_STEPS, retryDelayMinutes
 */
function pickNextStep(domains, maxAttempts, nowMs) {
  const ready = []
  for (const d of domains || []) {
    const byStep = new Map((d.domain_onboarding_steps || []).map((s) => [s.step, s]))
    const step = ONBOARDING_STEPS.find((name) => {
      const s = byStep.get(name)
      return !s || (s.status !== 'done' && s.status !== 'skipped')
    })
    if (!step) continue
    const row = byStep.get(step) || { status: 'pending', attempts: 0, updated_at: d.created_at }
    const attempts = Number(row.attempts) || 0
    if (attempts >= maxAttempts) continue // stuck: needs a person (see last_error)
    const lastTried = Date.parse(row.updated_at || d.created_at || 0) || 0
    if (row.status === 'failed' && nowMs - lastTried < retryDelayMinutes(attempts) * 60_000) continue
    ready.push({ domain: d.domain, step, attempts, lastTried })
  }
  ready.sort((a, b) => a.lastTried - b.lastTried)
  return ready[0] || null
}

/**
 * The domain_onboarding_steps row to write for a finished attempt.
 * outcome: { ok, error?, evidence?, soft?, final? }
 *   soft  -- a failure that shouldn't block onboarding (recorded as 'skipped')
 *   final -- a failure retrying can't fix (attempts jump to maxAttempts)
 */
function stepRecord(pick, outcome, maxAttempts, nowIso) {
  const attempts = outcome.final ? maxAttempts : (Number(pick.attempts) || 0) + 1
  const status = outcome.ok ? 'done' : outcome.soft ? 'skipped' : 'failed'
  return {
    domain: pick.domain,
    step: pick.step,
    status,
    attempts,
    last_error: outcome.ok ? null : String(outcome.error || 'failed').slice(0, 2000),
    evidence: outcome.evidence || {},
    updated_at: nowIso,
  }
}

/** Short stable hash for Porkbun Idempotency-Key headers. */
function shortHash(text) {
  let h = 5381
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0
  return h.toString(36)
}

/** Record value as Porkbun stores TXT: without surrounding/joining quotes. */
function normalizeContent(type, content) {
  let c = String(content || '').trim()
  if (type === 'TXT') c = c.replace(/"\s*"/g, '').replace(/^"|"$/g, '')
  if (type === 'MX' || type === 'CNAME' || type === 'ALIAS') c = c.toLowerCase().replace(/\.$/, '')
  return c
}

/**
 * Porkbun DNS changes that make the zone match Conduit's expected records.
 * checks: Conduit DnsCheck[] ({ type, host, recordType, expected })
 * records: Porkbun records ({ id, name (FQDN), type, content, prio })
 * Returns { error } or { ops: [...deletes, ...creates] } -- deletes first so
 * a conflicting record is gone before its replacement is added.
 * Never touches Porkbun URL-forwarding records (uixie.porkbun.com).
 * uses: normalizeContent, shortHash
 */
function planDns(domain, checks, records) {
  const desired = []
  for (const c of checks || []) {
    const expected = String(c.expected || '')
    if (!expected || expected.startsWith('(') || /^generate/i.test(expected)) {
      return { error: `No usable expected value for ${c.type} yet: ${expected || 'empty'}` }
    }
    const name = c.host === '@' ? '' : c.host
    if (c.recordType === 'MX') {
      const [prio, host] = expected.split(/\s+/)
      desired.push({ name, type: 'MX', content: normalizeContent('MX', host), prio: Number(prio) || 10 })
    } else {
      desired.push({ name, type: c.recordType, content: normalizeContent(c.recordType, expected) })
    }
  }
  if (desired.length === 0) return { error: 'Conduit returned no DNS checks for this domain' }

  const rel = (fqdn) => {
    const n = String(fqdn || '').toLowerCase().replace(/\.$/, '')
    return n === domain ? '' : n.endsWith(`.${domain}`) ? n.slice(0, -(domain.length + 1)) : n
  }
  const existing = (records || []).map((r) => ({
    id: String(r.id),
    name: rel(r.name),
    type: String(r.type).toUpperCase(),
    content: normalizeContent(String(r.type).toUpperCase(), r.content),
    prio: r.prio == null ? null : Number(r.prio),
  }))
  const same = (a, b) => a.name === b.name && a.type === b.type && a.content === b.content && (a.type !== 'MX' || Number(a.prio) === Number(b.prio))

  // A record conflicts when it sits where a desired record goes and isn't it.
  const conflicts = (r) => {
    if (desired.some((d) => same(d, r))) return false
    if (/pixie\.porkbun\.com/i.test(r.content)) return true // Porkbun parking page
    if (r.type === 'MX' && r.name === '') return true // e.g. Porkbun email forwarding
    if (r.type === 'TXT' && r.name === '' && /^v=spf1/i.test(r.content)) return true // a second SPF breaks SPF
    return desired.some((d) => d.name === r.name && d.type === r.type && r.type !== 'TXT') ||
      desired.some((d) => d.name === r.name && d.type === 'TXT' && r.type === 'TXT' && d.name !== '')
  }

  const ops = []
  for (const r of existing.filter(conflicts)) {
    ops.push({ op: 'delete', id: r.id, name: r.name, type: r.type, content: r.content, idemKey: `del-${domain}-${r.id}` })
  }
  for (const d of desired) {
    if (existing.some((r) => same(d, r))) continue
    const op = { op: 'create', name: d.name, type: d.type, content: d.content, ttl: 600 }
    if (d.type === 'MX') op.prio = d.prio
    op.idemKey = `add-${domain}-${shortHash(`${d.type}|${d.name}|${d.content}|${d.prio || ''}`)}`
    ops.push(op)
  }
  return { ops }
}

/**
 * URL forwards so the bare domain and www 301 to redirectTo.
 * forwards: Porkbun forwards ({ id, subdomain, location, type })
 */
function planForwards(domain, forwards, redirectTo) {
  const ops = []
  for (const sub of ['', 'www']) {
    const mine = (forwards || []).filter((f) => String(f.subdomain || '') === sub)
    const good = mine.find((f) => f.location === redirectTo && f.type === 'permanent')
    for (const f of mine) if (f !== good) ops.push({ op: 'delete', id: String(f.id), subdomain: sub, idemKey: `fwd-del-${domain}-${f.id}` })
    if (!good) ops.push({ op: 'create', subdomain: sub, location: redirectTo, idemKey: `fwd-add-${domain}-${sub || 'root'}` })
  }
  return ops
}

/** Lowercase ASCII letters only: "José" -> "jose". */
function asciiLocal(text) {
  return String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '')
}

/**
 * The mailboxes to create for a domain: `count` different people from
 * senderNames, starting at a domain-dependent offset so every domain doesn't
 * get the same five names. Local part = first name, or first.last if two
 * people share a first name.
 * uses: shortHash, asciiLocal
 */
function planMailboxes(domain, senderNames, count) {
  const names = (senderNames || []).map((n) => String(n).trim()).filter(Boolean)
  if (names.length < count) {
    return { error: `Add at least ${count} sender names (first and last) to senderNames in the Settings node; found ${names.length}.` }
  }
  const start = parseInt(shortHash(domain), 36) % names.length
  const picked = Array.from({ length: count }, (_, i) => names[(start + i) % names.length])
  const firsts = picked.map((n) => asciiLocal(n.split(/\s+/)[0]))
  const mailboxes = picked.map((full, i) => {
    const parts = full.split(/\s+/)
    const first = firsts[i]
    const last = asciiLocal(parts.slice(1).join(''))
    const clash = firsts.filter((f) => f === first).length > 1
    const prefix = clash && last ? `${first}.${last}` : first
    return { domain, prefix, displayName: full }
  })
  if (mailboxes.some((m) => !m.prefix)) return { error: 'A sender name has no usable letters for a mailbox name.' }
  return { mailboxes }
}

if (typeof module !== 'undefined') {
  module.exports = {
    ONBOARDING_STEPS, findNewDomains, retryDelayMinutes, pickNextStep, stepRecord,
    shortHash, normalizeContent, planDns, planForwards, asciiLocal, planMailboxes,
  }
}
