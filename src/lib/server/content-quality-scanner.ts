import 'server-only'

export interface ContentQualityIssue {
  severity: 'high' | 'medium' | 'low'
  type:
    | 'subject_caps'
    | 'subject_fake_thread'
    | 'subject_spam_words'
    | 'subject_punctuation'
    | 'excessive_links'
    | 'missing_personalization'
    | 'image_heavy'
    | 'deceptive_otp_or_callback'
    | 'missing_unsubscribe_tag'
  title: string
  description: string
}

export interface ContentQualityScanResult {
  score: number // 0-100
  grade: 'A' | 'B' | 'C' | 'D' | 'F'
  isSafe: boolean
  issues: ContentQualityIssue[]
  stats: {
    linkCount: number
    wordCount: number
    hasPersonalization: boolean
    uppercaseSubjectPercent: number
  }
}

const HIGH_RISK_SPAM_WORDS = [
  'act now',
  'urgent',
  'limited time only',
  '100% free',
  'guaranteed',
  'risk-free',
  'winner',
  'cash bonus',
  'no cost',
  'click here',
  'exclusive deal',
  'make money fast',
  'instant profit',
  'unclaimed reward',
]

const PERSONALIZATION_TOKEN_REGEX = /\{\{\s*(firstName|first_name|name|company|companyName|company_name|title|city|customFields\.\w+)\s*\}\}/i

/**
 * Analyzes email subject and body copy for common deliverability and spam filter triggers.
 * Used as a preflight quality gate before launching cold outreach campaigns.
 */
export function scanContentQuality(input: {
  subject: string
  bodyHtml?: string
  bodyText?: string
}): ContentQualityScanResult {
  const subject = (input.subject || '').trim()
  const rawHtml = input.bodyHtml || ''
  const rawText = input.bodyText || rawHtml.replace(/<[^>]*>?/gm, ' ')
  const cleanText = rawText.replace(/\s+/g, ' ').trim()

  const issues: ContentQualityIssue[] = []
  let deduction = 0

  // 1. Subject checks
  // 1a. Subject ALL CAPS
  const letters = subject.replace(/[^a-zA-Z]/g, '')
  const upperLetters = subject.replace(/[^A-Z]/g, '')
  const uppercaseSubjectPercent = letters.length > 0 ? (upperLetters.length / letters.length) * 100 : 0

  if (letters.length >= 6 && uppercaseSubjectPercent > 60) {
    issues.push({
      severity: 'high',
      type: 'subject_caps',
      title: 'Subject Line in ALL CAPS',
      description: `${Math.round(uppercaseSubjectPercent)}% of subject letters are capitalized. Filters treat heavy capitalization as aggressive spam.`,
    })
    deduction += 25
  }

  // 1b. Fake "Re:" / "Fwd:" prefix on cold messages
  if (/^(re|fwd):\s*/i.test(subject)) {
    issues.push({
      severity: 'high',
      type: 'subject_fake_thread',
      title: 'Disguised "Re:" / "Fwd:" Thread Trick',
      description: 'Using artificial "Re:" or "Fwd:" prefixes on outbound cold email violates RFC sender trust guidelines and is heavily penalized by ESP spam heuristics.',
    })
    deduction += 30
  }

  // 1c. High-risk urgency spam phrases
  const lowerSubject = subject.toLowerCase()
  const matchedSpamWords = HIGH_RISK_SPAM_WORDS.filter((phrase) => lowerSubject.includes(phrase))
  if (matchedSpamWords.length > 0) {
    issues.push({
      severity: 'medium',
      type: 'subject_spam_words',
      title: 'High-Risk Spam Trigger Words in Subject',
      description: `Subject contains trigger phrases: "${matchedSpamWords.join('", "')}". Rephrase with natural, conversational business language.`,
    })
    deduction += 20 * matchedSpamWords.length
  }

  // 1d. Excessive punctuation in subject
  if (/([!?$*]){2,}/.test(subject)) {
    issues.push({
      severity: 'medium',
      type: 'subject_punctuation',
      title: 'Excessive Punctuation in Subject',
      description: 'Subject contains repeated punctuation (e.g. "!!", "???", "$$"). This increases spam score in rspamd and SpamAssassin.',
    })
    deduction += 15
  }

  // 2. Body checks
  // 2a. Word count & link density
  const words = cleanText.split(/\s+/).filter((w) => w.length > 0)
  const wordCount = words.length

  const htmlLinkMatches = rawHtml.match(/<a\s+[^>]*href=/gi) || []
  const textUrlMatches = cleanText.match(/https?:\/\/[^\s<>"']+/gi) || []
  const linkCount = Math.max(htmlLinkMatches.length, textUrlMatches.length)

  if (linkCount > 2) {
    issues.push({
      severity: linkCount >= 4 ? 'high' : 'medium',
      type: 'excessive_links',
      title: `High Link Count (${linkCount} links)`,
      description: `Detected ${linkCount} links in email body. For cold outreach deliverability, limit to 1-2 links (or 0 in initial email) to maximize primary inbox placement.`,
    })
    deduction += linkCount >= 4 ? 25 : 15
  }

  // 2b. Missing personalization tokens
  const fullContent = `${subject} ${rawHtml} ${rawText}`
  const hasPersonalization = PERSONALIZATION_TOKEN_REGEX.test(fullContent)
  if (!hasPersonalization) {
    issues.push({
      severity: 'low',
      type: 'missing_personalization',
      title: 'No Personalization Tokens Detected',
      description: 'Email does not contain {{firstName}} or company personalization tokens. Static identical blast copies suffer higher spam placement than personalized outreach.',
    })
    deduction += 10
  }

  // 2c. Image-heavy / minimal text
  const imgMatches = rawHtml.match(/<img\s+[^>]*src=/gi) || []
  if (imgMatches.length > 0 && wordCount < 30) {
    issues.push({
      severity: 'high',
      type: 'image_heavy',
      title: 'Image-Heavy Email with Minimal Copy',
      description: 'Contains images with very little text. Spammers often use images to hide text from filters, so providers treat low text-to-image ratios with high suspicion.',
    })
    deduction += 25
  }

  // 2d. Deceptive OTP / verification code or billing/checkout callback lures (TOAD protection)
  const deceptiveRegex = /\b(one-time\s+passcode|otp\s+is\s+\d+|verification\s+code\s+is\s+\d+|verify\s+your\s+request|issue\s+regarding\s+checkout|unrecognized\s+charge)\b/i
  if (deceptiveRegex.test(fullContent)) {
    issues.push({
      severity: 'high',
      type: 'deceptive_otp_or_callback',
      title: 'Deceptive OTP or Checkout Callback Lure Detected',
      description: 'Message contains fabricated verification/OTP codes or billing/checkout callback lures. These patterns trigger anti-phishing (TOAD) classifiers and permanent domain blocks.',
    })
    deduction += 40
  }

  // 2e. Missing explicit {{UnsubscribeURL}} tag in body
  const unsubscribeTagRegex = /\{\{\s*(UnsubscribeURL|unsubscribe_url)\s*\}\}|\/api\/unsubscribe/i
  if (!unsubscribeTagRegex.test(`${rawHtml} ${rawText}`)) {
    issues.push({
      severity: 'low',
      type: 'missing_unsubscribe_tag',
      title: 'Missing Explicit {{UnsubscribeURL}} Tag',
      description: 'Template does not explicitly include {{UnsubscribeURL}}. A compliant unsubscribe footer will be appended automatically at send time.',
    })
    deduction += 5
  }

  const score = Math.max(0, 100 - deduction)
  let grade: 'A' | 'B' | 'C' | 'D' | 'F' = 'A'
  if (score < 50) grade = 'F'
  else if (score < 65) grade = 'D'
  else if (score < 75) grade = 'C'
  else if (score < 88) grade = 'B'

  return {
    score,
    grade,
    isSafe: score >= 70 && !issues.some((i) => i.severity === 'high'),
    issues,
    stats: {
      linkCount,
      wordCount,
      hasPersonalization,
      uppercaseSubjectPercent: Math.round(uppercaseSubjectPercent),
    },
  }
}
