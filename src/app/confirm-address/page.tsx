'use client'
import { useState } from 'react'

export default function ConfirmAddress() {
  const [step, setStep] = useState('request')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return <section className="ops-panel ops-body mx-auto max-w-md space-y-5">
    <h1 className="text-xl font-semibold">Confirm your email address</h1>
    {step === 'done' ? <p role="status">Address confirmed. You can close this page.</p> :
      <form className="space-y-4" onSubmit={async e => {
        e.preventDefault()
        const input = new FormData(e.currentTarget).get('value')
        setBusy(true)
        setError('')
        try {
          const res = await fetch('/api/mailbox-confirmation', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: step, token: location.hash.slice(1), ...(step === 'request' ? { email: input, consent: true } : { code: input }) }) })
          const data = await res.json()
          if (!res.ok) throw new Error(data.error)
          setStep(step === 'request' ? 'confirm' : 'done')
        } catch (err) { setError(err instanceof Error ? err.message : 'Try again later.') }
        finally { setBusy(false) }
      }}>
        <p>{step === 'request' ? 'Request one email to prove you control this address. This does not subscribe you to marketing.' : 'Paste the code from your inbox within 15 minutes.'}</p>
        <label className="block">{step === 'request' ? 'Your email address' : 'Confirmation code'}
          <input key={step} required name="value" type={step === 'request' ? 'email' : 'text'} className="ops-field mt-2 w-full" />
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="ops-button" data-variant="primary" disabled={busy}>{busy ? 'Please wait…' : step === 'request' ? 'Email me a code' : 'Confirm address'}</button>
      </form>}
  </section>
}
