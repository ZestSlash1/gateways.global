import { randomBytes, createHash } from 'node:crypto'
import nodemailer from 'nodemailer'
import { NextRequest } from 'next/server'
import { getSupabaseAdminClient, requireRole } from '@/lib/server/auth'
import { getSmtpConfig } from '@/lib/server/secrets'
import { scannerTls } from '@/lib/server/imap-tls'
import { supabaseVerificationStore } from '@/lib/server/mailbox-verification-store'
import { filterSuppressed } from '@/lib/suppression'
import { z } from 'zod'

const digest = (s: string) => createHash('sha256').update(s).digest('hex')
const fail = (error: string, status = 400) => Response.json({ error }, { status })
const origin = 'https://mail.gateways.global'
const emailSchema = z.string().trim().toLowerCase().email().max(254)

export async function POST(req: NextRequest) {
  if (req.headers.get('origin') !== origin || !req.headers.get('content-type')?.includes('application/json')) return fail('Invalid origin', 403)
  const body = await req.json().catch(() => null)
  const db = getSupabaseAdminClient()
  if (!db || !body) return fail('Confirmation unavailable')
  const invitations = () => db.from('mailbox_invitations')
  try {
    if (body.action === 'invite') {
      const auth = await requireRole(req, 'operator')
      if (auth.errorResponse) return auth.errorResponse
      const email = emailSchema.parse(body.email)
      const history = await supabaseVerificationStore.history!([email])
      if (history.has(email) && history.get(email) !== 'lead') return fail('Excluded by contact history')
      const token = randomBytes(32).toString('hex')
      const yesterday = new Date(Date.now() - 86400000).toISOString()
      await invitations().delete().lt('created_at', yesterday)
      const { error } = await invitations().insert({ email, invitation: digest(token) })
      if (error) return fail(error.code === '23505' ? 'Only one invitation per address per day.' : 'Cannot create invitation', 409)
      return Response.json({ url: origin + '/confirm-address#' + token }, { headers: { 'Cache-Control': 'no-store' } })
    }
    const invitation = digest(z.string().regex(/^[a-f0-9]{64}$/).parse(body.token))
    if (body.action === 'confirm') {
      const proof = digest(z.string().trim().regex(/^[a-f0-9]{24}$/).parse(body.code))
      const { data, error } = await db.rpc('confirm_mailbox', { p_invitation: invitation, p_proof: proof })
      return data === true && !error ? Response.json({ ok: true }) : fail('Invalid, used or expired code.')
    }
    if (body.action !== 'request' || body.consent !== true) return fail('Consent required')
    const email = emailSchema.parse(body.email)
    const code = randomBytes(12).toString('hex')
    const now = Date.now()
    // An invitation is bound to one address and atomically authorizes one message.
    const { data, error } = await invitations().update({ proof: digest(code), requested_at: new Date(now).toISOString() })
      .eq('invitation', invitation).eq('email', email).is('requested_at', null)
      .gt('created_at', new Date(now - 86400000).toISOString()).select('email').maybeSingle()
    if (!data || error) return fail('Check your address. Invitations expire after one day and can only be used once.')
    const history = await supabaseVerificationStore.history!([email])
    if ((history.has(email) && history.get(email) !== 'lead') || (await filterSuppressed('gateways.global', [email])).suppressed.length) {
      return fail('Confirmation unavailable for this address.')
    }
    const { host, port, secure, user, password } = getSmtpConfig()
    const trusted = host === '127.0.0.1' ? scannerTls() : undefined
    const smtp = nodemailer.createTransport({ host, port, secure, requireTLS: true, auth: { user, pass: password },
      tls: { ...trusted?.tls, servername: trusted?.servername || host, rejectUnauthorized: true } })
    await smtp.sendMail({ from: user, to: email, subject: 'Your Dispatch confirmation code',
      text: 'Enter this code on the confirmation page within 15 minutes.\n\n' + code + '\n\nIf you did not request it, ignore this message.' })
    return Response.json({ ok: true })
  } catch (err) {
    return err instanceof z.ZodError ? fail('Check the address, invitation or code.') : fail('Confirmation unavailable. Contact the operator.', 503)
  }
}
