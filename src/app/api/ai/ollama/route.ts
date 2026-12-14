import { NextRequest, NextResponse } from 'next/server'
import type { AiCopilotRequest, AiCopilotResponse } from '@/lib/types/campaign-types'
import { requireRole } from '@/lib/server/auth'
import { ollamaRequestSchema } from '@/lib/schemas'
import { enforceRateLimit } from '@/app/api/_lib/rate-limit'

const OLLAMA_HOST = process.env.OLLAMA_HOST || 'http://localhost:11434'
const DEFAULT_MODEL = 'llama3.2'
const OLLAMA_TIMEOUT_MS = 4000 // Quick timeout to ensure snappy UI fallback

/**
 * GET: whether the server can reach Ollama, and which models it has. The
 * Settings tab used to "test" a URL typed in the browser and report
 * "connected" with a random latency when the request failed.
 */
export async function GET(req: NextRequest) {
  const auth = await requireRole(req, 'viewer')
  if (auth.errorResponse) return auth.errorResponse

  const started = Date.now()
  try {
    const res = await fetch(`${OLLAMA_HOST}/api/tags`, { signal: AbortSignal.timeout(2500), cache: 'no-store' })
    if (!res.ok) throw new Error(`Ollama answered HTTP ${res.status}`)
    const data = (await res.json()) as { models?: Array<{ name?: string }> }
    return NextResponse.json({
      ok: true,
      host: OLLAMA_HOST,
      latencyMs: Date.now() - started,
      defaultModel: DEFAULT_MODEL,
      models: (data.models || []).map((m) => m.name).filter((n): n is string => Boolean(n)),
    })
  } catch (err) {
    return NextResponse.json({
      ok: false,
      host: OLLAMA_HOST,
      defaultModel: DEFAULT_MODEL,
      models: [],
      error: err instanceof Error ? err.message : String(err),
    })
  }
}

export async function POST(req: NextRequest) {
  // 1. RBAC authentication guard
  const auth = await requireRole(req, 'operator')
  if (auth.errorResponse) return auth.errorResponse

  // 2. Rate limit enforcement (10 requests/min for Ollama)
  const rateLimit = await enforceRateLimit(req, 'ollama', auth.user.id)
  if (rateLimit.errorResponse) return rateLimit.errorResponse

  // 3. Request body parsing and validation via Zod
  const rawBody = await req.json().catch(() => ({}))
  const parsed = ollamaRequestSchema.safeParse(rawBody)
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Validation failed', issues: parsed.error.issues },
      { status: 400 }
    )
  }

  const {
    prompt,
    mode = 'generate',
    model = DEFAULT_MODEL,
    currentCopy = '',
    company = '{{company}}',
  } = parsed.data

  // Only ever tell the model to use the number the operator configured; if
  // none is set it must not invent one (a placeholder would end up in real mail).
  const callbackNumber =
    typeof rawBody?.callbackNumber === 'string' ? rawBody.callbackNumber.trim() : ''
  const phoneClause = callbackNumber
    ? `phone number "${callbackNumber}"`
    : 'no phone number (none is configured - do not invent one)'

  // Construct optimized system instructions for Ollama
  let systemPrompt = `You are Dispatch AI, an elite cold email copywriter specializing in inbound telephone callback conversion.
Your goal is to write cold emails that convince high-value B2B decision makers to pick up the phone and call back the sender's live dispatcher hotline.
`

  if (mode === 'generate') {
    systemPrompt += `Generate a high-converting cold email tailored to: "${prompt}".
Include a prominent callback block with ${phoneClause}, live dispatcher hours (9 AM - 6 PM EST), and a direct "Call Now" CTA. Keep paragraphs short (1-2 sentences). Use {{firstName}} and ${company} merge tags.`
  } else if (mode === 'rewrite') {
    systemPrompt += `Rewrite the following email copy to make it punchier, more concise, eliminate corporate fluff, and add an unmistakable telephone callback CTA with ${phoneClause}:\n\n${currentCopy || prompt}`
  } else if (mode === 'spintax') {
    systemPrompt += `Transform the following email copy into valid spintax using {option1|option2|option3} syntax for greetings, opening hooks, and CTAs while retaining merge tags {{firstName}} and ${company}:\n\n${currentCopy || prompt}`
  } else if (mode === 'callback-cta') {
    systemPrompt += `Generate 3 distinct, ultra-high-converting callback CTA blocks with ${phoneClause}, live dispatcher hours badge, and click-to-call links. Context: "${prompt}".`
  }

  // Attempt to query local Ollama with timeout
  try {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), OLLAMA_TIMEOUT_MS)

    const ollamaRes = await fetch(`${OLLAMA_HOST}/api/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        prompt: systemPrompt,
        stream: false,
        options: {
          temperature: parsed.data.temperature ?? 0.7,
          top_p: 0.9,
        },
      }),
    })

    clearTimeout(timeoutId)

    if (ollamaRes.ok) {
      const data = await ollamaRes.json()
      if (data && typeof data.response === 'string' && data.response.trim().length > 0) {
        return NextResponse.json({
          success: true,
          source: 'ollama',
          model,
          mode,
          text: data.response.trim(),
          suggestions: [
            'Generated via local Ollama ' + model,
            'Check merge tags before scheduling',
          ],
        } satisfies AiCopilotResponse)
      }
    }
  } catch {
    // Ollama is offline or timed out - graceful fallback
  }

  // Ollama runs on the operator's own machine, so on a hosted server it is
  // normally unreachable. Say so instead of returning canned copy that looks
  // AI-generated (and previously carried a made-up phone number and sender).
  return NextResponse.json(
    {
      success: false,
      source: 'ollama',
      model,
      mode,
      text: '',
      offlineNotice:
        'The AI copilot is unavailable: no local Ollama instance could be reached from this server. Write the copy manually, or run Ollama and point the app at it.',
    } satisfies AiCopilotResponse,
    { status: 503 }
  )
}
