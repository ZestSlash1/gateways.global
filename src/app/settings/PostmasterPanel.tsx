'use client'

import { useEffect, useState } from 'react'
import type { PostmasterDomainRecord } from '@/lib/server/postmaster-service'

export function PostmasterPanel({ domains }: { domains: string[] }) {
  const [selected, choose] = useState('')
  const domain = selected || domains[0]
  const [record, setRecord] = useState<PostmasterDomainRecord | null>()
  const [message, setMessage] = useState('')
  const [issue, setIssue] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (!domain) return
    const controller = new AbortController()
    setRecord(undefined)
    setIssue('')
    setMessage('')
    fetch('/api/postmaster?domain=' + encodeURIComponent(domain), { signal: controller.signal })
      .then(res => res.json()).then(body => {
        if (!body.ok) throw new Error()
        if (!controller.signal.aborted) setRecord(body.data)
      }).catch(() => { if (!controller.signal.aborted) setIssue('Could not load Postmaster history.') })
    return () => controller.abort()
  }, [domain])
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    setSaving(true)
    setIssue('')
    setMessage('')
    try {
      const res = await fetch('/api/postmaster', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain, reputation: data.get('reputation'),
          userReportedSpamRate: Number(data.get('spam')) / 100, dmarcSuccessRate: Number(data.get('alignment')) / 100,
          verificationTxt: record?.verificationTxt, spfSuccessRate: record?.spfSuccessRate, dkimSuccessRate: record?.dkimSuccessRate }),
      })
      const body = await res.json()
      if (!res.ok || !body.record) throw new Error()
      setRecord(body.record)
      setMessage('Saved measurements for ' + domain)
      form.reset()
    } catch { setIssue('Could not save the measurements. Check your access and try again.') }
    finally { setSaving(false) }
  }
  return <section className="ops-panel">
    <div className="ops-panel-head">
      <div><h2>Google Postmaster Tools</h2><p>Record what Postmaster shows for this domain. Launch is blocked only by a real problem — Bad/Low reputation, spam rate at or above 0.3%, or measured DMARC alignment at or below 95%. Google no longer publishes a reputation score and hides spam rate at low volume, so a blank or unknown reading does not block sending.</p></div>
      {domain && <select className="ops-button" aria-label="Sending domain" value={domain} disabled={saving} onChange={e => choose(e.target.value)}>
        {domains.map(d => <option key={d}>{d}</option>)}
      </select>}
    </div>
    <div className="ops-body space-y-4">
      {issue && <p className="ops-notice" data-tone="danger" role="alert">{issue}</p>}
      {message && <p className="ops-notice" data-tone="success" role="status">{message}</p>}
      {record && <dl className="ops-metrics">
        <div><dt>Reputation</dt><dd>{record.reputation}</dd></div>
        <div><dt>Spam rate</dt><dd>{record.userReportedSpamRate == null ? '—' : (record.userReportedSpamRate * 100).toFixed(3) + '%'}</dd></div>
        <div><dt>DMARC alignment</dt><dd>{record.dmarcSuccessRate == null ? '—' : (record.dmarcSuccessRate * 100).toFixed(2) + '%'}</dd></div>
        <div><dt>Last recorded</dt><dd>{new Date(record.updatedAt).toLocaleDateString()}</dd></div>
      </dl>}
      {!record && !issue && <p className="ops-notice" data-tone="warning">{!domain ? 'Waiting for a sending domain.' : record === null ? 'No measurements yet. Campaign launch is blocked.' : 'Loading measurements…'}</p>}
      {domain && record !== undefined && <form onSubmit={save} key={domain} className="flex flex-wrap gap-4 items-end text-sm">
        <label className="grid gap-2">Reputation<select name="reputation" className="ops-button" defaultValue="" required>
          <option disabled value="">Choose rating</option>{['HIGH','MEDIUM','LOW','BAD','UNKNOWN'].map(r => <option key={r}>{r}</option>)}
        </select></label>
        <label className="grid gap-2">Spam rate (%)<input name="spam" className="ops-button" type="number" min="0" max="100" step="any" required/></label>
        <label className="grid gap-2">DMARC alignment (%)<input name="alignment" className="ops-button" type="number" min="0" max="100" step="any" required/></label>
        <button className="ops-button" disabled={saving} data-variant="primary">{saving ? 'Saving…' : 'Record measurements'}</button>
      </form>}
    </div>
  </section>
}
