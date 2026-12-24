import type { CallbackPhoneSettings, EmailBlock } from '@/lib/types/campaign-types'

/**
 * Turns the content studio's blocks into the body template that is actually
 * sent. The studio preview renders the same text, so what the operator sees
 * is what recipients get. (Previously only each block's `content` was sent:
 * a button went out as its label without the link, bullet points as just
 * their heading, and the callback banner's QR code, SMS line and "live"
 * badge existed only in the preview.)
 */

export function isRealCallbackNumber(raw: string): boolean {
  const digits = (raw || '').replace(/\D/g, '')
  if (digits.length < 10) return false
  // Exchange 555 is reserved for fictional numbers (the studio's old placeholder).
  return digits.slice(-7, -4) !== '555'
}

/** The callback lines that go into the email, or '' when no real number is set. */
export function callbackBlockText(settings: CallbackPhoneSettings | undefined): string {
  const number = settings?.phoneNumber || ''
  if (!isRealCallbackNumber(number)) return ''
  const shown = settings?.displayFormattedNumber || number
  const tel = number.replace(/[^\d+]/g, '')
  const lines = [`${settings?.callCtaText?.trim() || 'Call us'}: ${shown}`]
  if (settings?.hoursText?.trim()) lines.push(settings.hoursText.trim())
  lines.push(`tel:${tel}`)
  return lines.join('\n')
}

/** Plain-text rendering of one block, exactly as it is sent. */
export function blockText(block: EmailBlock, callbackSettings?: CallbackPhoneSettings): string {
  switch (block.type) {
    case 'callback-phone':
      return callbackBlockText(callbackSettings)
    case 'button': {
      const label = String(block.content || block.settings?.buttonText || '').trim()
      const url = String(block.settings?.buttonUrl || '').trim()
      if (!url || url === 'tel:') return label
      return label ? `${label}: ${url}` : url
    }
    case 'value-props': {
      const heading = String(block.content || '').trim()
      const items = (block.settings?.valueProps || [])
        .filter((p) => p.title || p.desc)
        .map((p) => `- ${[p.title, p.desc].filter(Boolean).join(': ')}`)
      return [heading, ...items].filter(Boolean).join('\n')
    }
    case 'divider':
      return '---'
    default:
      return String(block.content || '')
  }
}

/**
 * The body template for a campaign: raw HTML when the operator supplied it
 * (then the blocks are ignored), otherwise the enabled blocks as text.
 */
export function composeBodyTemplate(
  blocks: EmailBlock[],
  rawHtml: string,
  callbackSettings?: CallbackPhoneSettings
): string {
  if (String(rawHtml || '').trim().length > 0) return rawHtml
  return (blocks || [])
    .filter((b) => b && b.enabled)
    .map((b) => blockText(b, callbackSettings))
    .filter((t) => t.trim().length > 0)
    .join('\n\n')
}
