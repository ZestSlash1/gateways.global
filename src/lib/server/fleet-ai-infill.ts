/**
 * AI Dynamic Infill Personalization
 * Replaces standard email template tags (firstName, company, signature, etc.)
 * and renders AI-generated contextual openings ({{ai_intro}}, {{ai_hook}})
 * with strict timeout protection and zero disruption to HTML styling.
 */

export interface InfillLead {
  firstName?: string
  lastName?: string
  company?: string
  jobTitle?: string
  email?: string
  date?: string
  amount?: string
  customFields?: Record<string, string>
}

export interface InfillPersona {
  displayName?: string
  title?: string
  signatureHtml?: string
}

import { DotLearningProfile, formatLearningsPromptContext } from './fleet-learning'

export interface InfillContext {
  lead: InfillLead
  persona?: InfillPersona
  customVariables?: Record<string, string>
  learningProfile?: DotLearningProfile
  aiPrompt?: string
  aiFallbackText?: string
  aiGenerator?: (prompt: string, context: Record<string, string>) => Promise<string>
  timeoutMs?: number
}


const DEFAULT_AI_FALLBACK = 'I came across your profile and wanted to connect directly.'
const DEFAULT_TIMEOUT_MS = 3000

/**
 * Executes the AI generation function with a strict timeout guard.
 */
async function resolveAiIntro(
  prompt: string,
  contextPayload: Record<string, string>,
  aiGenerator?: (prompt: string, context: Record<string, string>) => Promise<string>,
  fallbackText: string = DEFAULT_AI_FALLBACK,
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<string> {
  if (!aiGenerator) {
    return fallbackText
  }

  let timer: NodeJS.Timeout | undefined

  try {
    const timeoutPromise = new Promise<string>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error(`AI generation timed out after ${timeoutMs}ms`))
      }, timeoutMs)
    })

    const generationPromise = aiGenerator(prompt, contextPayload)
    const result = await Promise.race([generationPromise, timeoutPromise])

    if (!result || typeof result !== 'string' || result.trim().length === 0) {
      return fallbackText
    }

    return result.trim()
  } catch (err) {
    return fallbackText
  } finally {
    if (timer) {
      clearTimeout(timer)
    }
  }
}

/**
 * Interpolates lead context, persona details, and dynamic AI sentences into an HTML email template.
 */
export async function renderMissionHtml(
  html: string,
  context: InfillContext
): Promise<string> {
  if (!html) return ''

  const {
    lead,
    persona,
    aiPrompt = 'Generate a personalized 1-2 sentence email hook.',
    aiFallbackText = DEFAULT_AI_FALLBACK,
    aiGenerator,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    learningProfile,
  } = context

  // Check if AI dynamic tags are present before making any AI calls
  const hasAiIntro = /\{\{\s*(ai_intro|ai_hook)\s*\}\}/i.test(html)

  let aiIntroText = aiFallbackText
  if (hasAiIntro) {
    const contextPayload: Record<string, string> = {
      firstName: lead.firstName || '',
      lastName: lead.lastName || '',
      company: lead.company || '',
      jobTitle: lead.jobTitle || '',
      email: lead.email || '',
    }
    const effectivePrompt = learningProfile
      ? `${aiPrompt}\n\n${formatLearningsPromptContext(learningProfile)}`
      : aiPrompt

    aiIntroText = await resolveAiIntro(effectivePrompt, contextPayload, aiGenerator, aiFallbackText, timeoutMs)
  }

  // Fallback signature formatting if HTML signature is absent
  const formattedSignature =
    persona?.signatureHtml ||
    (persona?.displayName
      ? `<br>Best regards,<br><b>${persona.displayName}</b>${persona.title ? `<br><i>${persona.title}</i>` : ''}`
      : '')

  // Replace tags
  let rendered = html
    .replace(/\{\{\s*firstName\s*\}\}/gi, lead.firstName || 'there')
    .replace(/\{\{\s*first_name\s*\}\}/gi, lead.firstName || 'there')
    .replace(/\{\{\s*lastName\s*\}\}/gi, lead.lastName || '')
    .replace(/\{\{\s*last_name\s*\}\}/gi, lead.lastName || '')
    .replace(/\{\{\s*company\s*\}\}/gi, lead.company || 'your company')
    .replace(/\{\{\s*jobTitle\s*\}\}/gi, lead.jobTitle || 'Team')
    .replace(/\{\{\s*job_title\s*\}\}/gi, lead.jobTitle || 'Team')
    .replace(/\{\{\s*title\s*\}\}/gi, lead.jobTitle || 'Team')
    .replace(/\{\{\s*email\s*\}\}/gi, lead.email || '')
    .replace(/\{\{\s*signature\s*\}\}/gi, formattedSignature)
    .replace(/\{\{\s*senderName\s*\}\}/gi, persona?.displayName || '')
    .replace(/\{\{\s*displayName\s*\}\}/gi, persona?.displayName || '')
    .replace(/\{\{\s*(ai_intro|ai_hook)\s*\}\}/gi, aiIntroText)
    .replace(/\{\{\s*date\s*\}\}/gi, context.customVariables?.date || lead.date || 'this week')
    .replace(/\{\{\s*meetingDate\s*\}\}/gi, context.customVariables?.meetingDate || context.customVariables?.date || 'this week')
    .replace(/\{\{\s*amount\s*\}\}/gi, context.customVariables?.amount || lead.amount || '$5,000')

  // Replace any additional custom variables or lead custom fields
  const allCustom = {
    ...(lead.customFields || {}),
    ...(context.customVariables || {}),
  }

  for (const [key, value] of Object.entries(allCustom)) {
    if (value !== undefined && value !== null) {
      const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const regex = new RegExp(`\\{\\{\\s*${escapedKey}\\s*\\}\\}`, 'gi')
      rendered = rendered.replace(regex, String(value))
    }
  }

  return rendered
}

