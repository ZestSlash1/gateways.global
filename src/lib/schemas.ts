import { z } from 'zod'

/**
 * Domain regex helper:
 * Matches valid domain names like example.com, sub.example.co.uk,
 * allowing optional protocol and port during preprocessing or clean domains.
 */
export const domainRegex = /^(?:https?:\/\/)?(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}(?::\d+)?(?:\/.*)?$/

/**
 * 1. Ollama AI Copilot Request Schema (/api/ai/ollama)
 */
export const ollamaRequestSchema = z.object({
  prompt: z.string().min(1, 'Prompt must contain at least 1 character'),
  model: z.string().optional(),
  mode: z.enum(['generate', 'rewrite', 'spintax', 'callback-cta']).optional().default('generate'),
  currentCopy: z.string().optional(),
  company: z.string().optional(),
  maxTokens: z.number().int().positive().optional(),
  temperature: z.number().min(0).max(2).optional(),
})

export type OllamaRequest = z.infer<typeof ollamaRequestSchema>

/**
 * 2. Lead Item Schema (supports raw email string or structured lead object)
 */
export const leadItemSchema = z.union([
  z.string().email('Invalid email address format'),
  z.object({
    email: z.string().email('Invalid email address format'),
    name: z.string().optional(),
    firstName: z.string().optional(),
    lastName: z.string().optional(),
    company: z.string().optional(),
    phone: z.string().optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  }).passthrough(),
])

export type LeadItem = z.infer<typeof leadItemSchema>

/**
 * Blast Request Schema (/api/campaigns/blast)
 */
export const blastRequestSchema = z.object({
  campaignId: z.union([
    z.string().min(1, 'campaignId cannot be empty'),
    z.number().int().positive('campaignId must be positive integer'),
  ]),
  action: z.enum(['start', 'pause', 'resume', 'cancel', 'delete', 'modify']).optional().default('start'),
  leads: z.array(leadItemSchema).optional(),
  recipients: z.array(z.string()).optional(),
  leadCount: z.number().int().nonnegative().optional(),
  domain: z.string().optional(),
  name: z.string().optional(),
  subject: z.string().optional(),
  bodyTemplate: z.string().optional(),
  body: z.string().optional(),
  status: z.string().optional(),
  throttling: z.any().optional(),
  lists: z.array(z.number().int().positive()).optional(),
  template_id: z.number().int().positive().optional(),
  from_email: z.string().email().optional(),
  fromMailboxes: z.array(z.string().email()).optional(),
  trackOpens: z.boolean().optional(),
  actor: z.string().optional(),
})

export type BlastRequest = z.infer<typeof blastRequestSchema>

/**
 * 3. DNS Verify Request Schema (/api/dns/verify)
 */
export const dnsVerifyRequestSchema = z.object({
  domain: z
    .string()
    .min(1, 'domain is required')
    .refine((val) => domainRegex.test(val.trim()), {
      message: 'Invalid domain format',
    }),
  dkimSelector: z.string().optional(),
})

export type DnsVerifyRequest = z.infer<typeof dnsVerifyRequestSchema>

/**
 * 4. Go-Live Request Schema (/api/go-live)
 */
export const goLiveRequestSchema = z.object({
  domain: z
    .string()
    .min(1, 'domain is required')
    .refine((val) => domainRegex.test(val.trim()), {
      message: 'Invalid domain format',
    }),
  confirm: z.boolean(),
  options: z.record(z.string(), z.unknown()).optional(),
})

export type GoLiveRequest = z.infer<typeof goLiveRequestSchema>

/**
 * 5. Unsubscribe Request Schema (/api/unsubscribe)
 */
export const unsubscribeRequestSchema = z.object({
  email: z.string().email('Valid email address is required'),
  domain: z.string().optional(),
  campaignId: z.union([z.string(), z.number()]).optional(),
  reason: z.string().optional(),
})

export type UnsubscribeRequest = z.infer<typeof unsubscribeRequestSchema>

/**
 * 6. Test Email Request Schema (/api/campaigns/send-test)
 */
export const sendTestEmailRequestSchema = z.object({
  to: z.string().email('Valid recipient email address is required'),
  domain: z.string().optional(),
  subject: z.string().optional(),
  bodyTemplate: z.string().optional(),
  from: z.string().email().optional(),
})

export type SendTestEmailRequest = z.infer<typeof sendTestEmailRequestSchema>
