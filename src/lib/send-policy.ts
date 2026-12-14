/**
 * Per-recipient and per-message sending rules that don't depend on state.
 */

/**
 * Microsoft's consumer mailboxes (Outlook.com, Hotmail, Live, MSN). Since
 * 2025-10-12 they have been reported to silently drop mail from whole
 * Hetzner address ranges -- accepted at SMTP, never delivered, no bounce --
 * whatever the sender's SPF/DKIM/DMARC. Sending to them from this server
 * spends warmup volume on mail nobody receives, so those rows are skipped
 * (not suppressed: they can be sent once mail to Microsoft goes out another way).
 * Microsoft 365 business mailboxes on company domains are not affected.
 */
const MICROSOFT_CONSUMER = /^(?:hotmail|outlook|live|msn|windowslive|passport)\.(?:[a-z]{2,3}|co\.[a-z]{2}|com\.[a-z]{2})$/

export function isMicrosoftConsumerAddress(email: string): boolean {
  const domain = String(email || '').toLowerCase().trim().split('@')[1] || ''
  return MICROSOFT_CONSUMER.test(domain)
}

/** Whether Microsoft consumer recipients are skipped (default on; MICROSOFT_CONSUMER_SEND=1 turns it off). */
export function skipMicrosoftConsumer(): boolean {
  return process.env.MICROSOFT_CONSUMER_SEND?.trim() !== '1'
}

/**
 * Gmail's Feedback-ID header: up to four colon-separated fields, the last
 * one a constant sender id. Postmaster Tools then reports complaint spikes
 * per campaign / mailbox instead of only per domain. Fields can't contain
 * colons, so the campaign id is shortened and anything unsafe is stripped.
 */
export function feedbackIdHeader(campaignId: string, sendingMailbox: string): string {
  const clean = (s: string) => String(s || '').toLowerCase().replace(/[^a-z0-9._-]/g, '')
  const [local = '', domain = ''] = String(sendingMailbox || '').split('@')
  const campaign = clean(campaignId).slice(0, 12) || 'none'
  return `${campaign}:${clean(local) || 'none'}:${clean(domain) || 'none'}:conduit`
}
