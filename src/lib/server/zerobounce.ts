import 'server-only'
import type { MailboxVerifierProvider } from './mailbox-verifier'
import { normalizeEmail, type MailboxCheck } from '../mailbox-verdict'

export function zeroBounceResult(email: string, status: string, sub: string): MailboxCheck {
  const value = status.toLowerCase().trim()
  const quota = sub === 'mailbox_quota_exceeded'
  const disposable = sub === 'disposable'
  const catchAll = value === 'catch-all' || sub === 'role_based_catch_all'
  return {
    email: normalizeEmail(email), provider: 'zerobounce', providerStatus: sub || value,
    verdict: quota || disposable || catchAll || ['abuse', 'spamtrap', 'do_not_mail'].includes(value) ? 'risky'
      : value === 'valid' ? 'deliverable' : value === 'invalid' ? 'undeliverable' : 'unknown',
    reason: [value, sub].filter(Boolean).join(' · '), isCatchAll: catchAll,
    isDisposable: disposable, isRoleAccount: sub.startsWith('role_based'), checkedAt: new Date().toISOString(),
  }
}

export function createZeroBounceProvider(key: string, fetchFn = fetch): MailboxVerifierProvider {
  async function call(path: string, id?: string, body?: FormData) {
    const url = new URL(path, 'https://bulkapi.zerobounce.net/v2/')
    if (id) url.search = new URLSearchParams({ api_key: key, file_id: id }).toString()
    const res = await fetchFn(url, { body, method: body ? 'POST' : 'GET', cache: 'no-store',
      signal: AbortSignal.timeout(90000), redirect: 'error' }).catch(() => null)
    if (!res?.ok) throw new Error('ZeroBounce request failed. Check connectivity and account status.')
    return res
  }

  return {
    name: 'zerobounce',
    async verifyOne() { throw new Error('ZeroBounce requires an explicit bulk submission.') },
    async getStatus() { return { online: false, detail: 'Configured for paid uploads. Credits checked at submission.' } },
    async createBulkTask(emails) {
      if (!emails.length || emails.some(e => /[\r\n,"]/.test(e))) throw new Error('Invalid CSV address')
      const form = new FormData()
      form.set('api_key', key)
      form.set('email_address_column', '1')
      form.set('has_header_row', 'true')
      form.set('file', new Blob(['email\r\n' + emails.join('\r\n')], { type: 'text/csv' }), 'dispatch.csv')
      const reply = await (await call('sendfile', undefined, form)).json()
      if (!reply.success || typeof reply.file_id !== 'string') throw new Error('ZeroBounce did not accept the list.')
      return { taskId: reply.file_id, submitted: emails.length }
    },
    async getBulkTask(taskId, total = 0) {
      const reply = await (await call('filestatus', taskId)).json()
      if (!reply.success || reply.file_id !== taskId) throw new Error('Could not read ZeroBounce file status.')
      const providerState = String(reply.file_status)
      const percent = Math.min(100, Math.max(0, parseFloat(reply.complete_percentage) || 0))
      const base = { taskId, total, providerState, checked: Math.floor(total * percent / 100) }
      if (providerState !== 'Complete') {
        return { ...base, state: /error|invalid|fail|cancel|deleted|reject/i.test(providerState) ? 'failed' : 'running' }
      }
      const file = await (await call('getfile', taskId)).text()
      const XLSX = await import('xlsx')
      if (!/status/i.test(file.split('\n', 1)[0])) throw new Error('Missing ZeroBounce result columns')
      const book = XLSX.read(file, { type: 'string', raw: true, sheetRows: total + 2 })
      const [header, ...rows] = XLSX.utils.sheet_to_json<string[]>(book.Sheets[book.SheetNames[0]], { header: 1, defval: '' })
      const columns = header.map(h => h.toLowerCase().replace(/[^a-z]/g, '').replace(/^zb/, ''))
      const status = columns.indexOf('status')
      const sub = columns.indexOf('substatus')
      if (status < 1 || !rows.length) throw new Error('Invalid ZeroBounce file')
      return { ...base, state: 'completed', checked: rows.length,
        results: rows.map(row => zeroBounceResult(row[0], row[status] || '', row[sub] || '')) }
    },
  }
}
