/**
 * Utility functions for converting between normal human-friendly plain text body
 * and RFC-compliant, responsive HTML email templates for Dot Missions.
 */

export const DEFAULT_EMAIL_CONTAINER_STYLE =
  "font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b; line-height: 1.6; max-width: 600px; margin: 0 auto; padding: 20px;"

export const DEFAULT_PARAGRAPH_STYLE = 'margin: 0 0 16px 0;'

export const DEFAULT_SIGNATURE_BLOCK = `  <div style="margin-top: 24px; border-top: 1px solid #e2e8f0; padding-top: 16px;">
    {{signature}}
  </div>`

export function hasSignatureTag(content: string): boolean {
  if (!content) return false
  return /\{\{\s*(signature|sender_signature)\s*\}\}/i.test(content)
}

/**
 * Ensures that an email body (HTML or plain text) includes a signature block.
 * Appends {{signature}} seamlessly if neither {{signature}} nor {{sender_signature}} is present.
 */
export function ensureEmailSignature(content: string): string {
  if (!content || !content.trim()) {
    return DEFAULT_SIGNATURE_BLOCK.trim()
  }
  if (hasSignatureTag(content)) {
    return content
  }

  // If it's a full HTML document with </body> tag
  if (/<\/body>/i.test(content)) {
    return content.replace(
      /<\/body>/i,
      `\n${DEFAULT_SIGNATURE_BLOCK}\n</body>`
    )
  }

  // If it contains HTML markup
  if (/<[a-z][\s\S]*>/i.test(content)) {
    return `${content.trim()}\n\n${DEFAULT_SIGNATURE_BLOCK}`
  }

  // Plain text: append signature placeholder
  return `${content.trim()}\n\n{{signature}}`
}

/**
 * Formats user input into clean, responsive email HTML.
 * If user entered plain text (like paragraphs separated by blank lines),
 * wraps them in responsive HTML paragraphs and appends {{signature}}.
 * If user entered HTML, ensures {{signature}} is present.
 */
export function formatEmailBodyHtml(
  content: string,
  options?: {
    containerStyle?: string
    paragraphStyle?: string
  }
): string {
  const trimmed = (content || '').trim()
  if (!trimmed) {
    return convertNormalTextToHtml('', { includeSignature: true })
  }

  // Detect whether content contains HTML tags
  const isHtml = /<([a-z][a-z0-9]*)\b[^>]*>/i.test(trimmed)
  if (isHtml) {
    return ensureEmailSignature(trimmed)
  }

  return convertNormalTextToHtml(trimmed, {
    containerStyle: options?.containerStyle,
    paragraphStyle: options?.paragraphStyle,
    includeSignature: true,
  })
}

/**
 * Converts a normal human-entered email body (paragraphs separated by blank lines)
 * into a complete, responsive HTML document.
 */
export function convertNormalTextToHtml(
  plainText: string,
  options?: {
    containerStyle?: string
    paragraphStyle?: string
    includeSignature?: boolean
  }
): string {
  const containerStyle = options?.containerStyle ?? DEFAULT_EMAIL_CONTAINER_STYLE
  const pStyle = options?.paragraphStyle ?? DEFAULT_PARAGRAPH_STYLE
  const includeSig = options?.includeSignature ?? true

  const trimmed = (plainText || '').trim()

  let paragraphsHtml = ''
  if (trimmed) {
    // Split into paragraphs by two or more newlines
    const rawParagraphs = trimmed.split(/\n\s*\n/)
    paragraphsHtml = rawParagraphs
      .map((para) => {
        const cleanPara = para.trim()
        if (!cleanPara) return ''
        // Replace single newlines within the paragraph with <br/>
        const withBr = cleanPara.replace(/\r?\n/g, '<br/>')
        return `  <p style="${pStyle}">${withBr}</p>`
      })
      .filter(Boolean)
      .join('\n')
  }

  const alreadyHasSig = hasSignatureTag(trimmed)
  const shouldIncludeSig = includeSig && !alreadyHasSig
  const signatureSection = shouldIncludeSig ? `\n${DEFAULT_SIGNATURE_BLOCK}` : ''

  return `<!DOCTYPE html>
<html>
<body style="${containerStyle}">
${paragraphsHtml ? paragraphsHtml + (shouldIncludeSig ? '\n' : '') : ''}${signatureSection}
</body>
</html>`
}

/**
 * Extracts plain, human-friendly text from an existing HTML email template,
 * removing boilerplate tags and signature blocks for comfortable editing.
 */
export function extractNormalTextFromHtml(html: string): string {
  if (!html || !html.trim()) return ''

  let working = html

  // Remove <style>...</style>, <script>...</script>, and <head>...</head> blocks
  working = working.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
  working = working.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
  working = working.replace(/<head[^>]*>[\s\S]*?<\/head>/gi, '')

  // Remove signature block if present (e.g. {{signature}} or signature container)
  working = working.replace(/<div[^>]*>[\s\S]*?\{\{\s*signature\s*\}\}[\s\S]*?<\/div>/gi, '')
  working = working.replace(/\{\{\s*signature\s*\}\}/gi, '')

  // Extract <p>...</p> tags if present
  const pRegex = /<p[^>]*>([\s\S]*?)<\/p>/gi
  const paragraphs: string[] = []
  let match: RegExpExecArray | null

  while ((match = pRegex.exec(working)) !== null) {
    let pContent = match[1]
    // Replace <br> or <br/> with newline
    pContent = pContent.replace(/<br\s*\/?>/gi, '\n')
    // Remove remaining HTML tags from inside paragraph (keep text & merge tags)
    pContent = pContent.replace(/<[^>]+>/g, '')
    // Decode common entities
    pContent = decodeHtmlEntities(pContent).trim()
    if (pContent) {
      paragraphs.push(pContent)
    }
  }

  if (paragraphs.length > 0) {
    return paragraphs.join('\n\n')
  }

  // Fallback: If no <p> tags were found, extract from <body> or strip tags
  const bodyMatch = working.match(/<body[^>]*>([\s\S]*?)<\/body>/i)
  if (bodyMatch) {
    working = bodyMatch[1]
  }

  // Replace <br> and closing block tags with newlines
  working = working.replace(/<br\s*\/?>/gi, '\n')
  working = working.replace(/<\/(p|div|tr|h[1-6])>/gi, '\n\n')
  working = working.replace(/<[^>]+>/g, '')
  working = decodeHtmlEntities(working)

  // Collapse 3+ newlines into 2
  return working
    .split(/\n\s*\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .join('\n\n')
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
}
