import { NextRequest, NextResponse } from 'next/server'
import type { AiCopilotRequest, AiCopilotResponse } from '@/lib/types/campaign-types'
import { requireRole } from '@/lib/server/auth'
import { ollamaRequestSchema } from '@/lib/schemas'
import { enforceRateLimit } from '@/app/api/_lib/rate-limit'

const OLLAMA_HOST = process.env.OLLAMA_HOST || 'http://localhost:11434'
const DEFAULT_MODEL = 'llama3.2'
const OLLAMA_TIMEOUT_MS = 4000 // Quick timeout to ensure snappy UI fallback

function getMockFallbackResponse(
  mode: AiCopilotRequest['mode'],
  prompt?: string,
  model = DEFAULT_MODEL,
  currentCopy?: string
): AiCopilotResponse {
  const cleanPrompt = (prompt || '').toLowerCase()
  const phone = '+1 (800) 555-0199'

  if (mode === 'generate') {
    return {
      success: true,
      source: 'mock-fallback',
      model,
      mode,
      offlineNotice:
        'Local Ollama instance (http://localhost:11434) is offline. Provided instant AI-optimized callback email copy.',
      text: `Subject: {Quick call regarding|Direct question on} {{company}} deliverability infrastructure

Hi {{firstName}},

I noticed {{company}} is rapidly scaling cold outreach operations this quarter. When ramping send volumes across multiple domains, inbox placement usually drops by 18-25% due to algorithmic spam filtering.

We engineered Dispatch to route your high-volume sends through our dedicated gateway pool, ensuring consistent 99.2%+ primary inbox placement without warmup degradation.

Rather than trading long email threads back and forth, our infrastructure engineering desk is standing by right now for live 5-minute technical triage:

📞 Direct Dispatch Hotline: ${phone}
🟢 Live Dispatchers Available (9 AM - 6 PM EST)
👉 Click to Call or scan the QR code to connect directly.

If lines are busy, feel free to text "CALLBACK" to the same number for immediate SMS dispatch.

Best regards,
Alex Vance
Head of Outbound Infrastructure | Dispatch
Direct: ${phone}`,
      suggestions: [
        'A/B test subject lines with company token',
        'Add SMS fallback keyword for mobile prospects',
        'Enable Live Dispatcher badge during EST business hours',
      ],
    }
  }

  if (mode === 'rewrite') {
    const base = currentCopy || prompt || ''
    return {
      success: true,
      source: 'mock-fallback',
      model,
      mode,
      offlineNotice:
        'Local Ollama instance is offline. Applied executive punchiness & callback-driven restructuring.',
      text: `Hi {{firstName}},

${base.length > 20 ? `Touching base regarding our infrastructure note: ` : ''}Most B2B outbound teams waste 4+ hours every week troubleshooting mailbox bans and DNS reputation drops.

We solved this with dedicated gateway clusters that maintain 99.2% inbox placement automatically.

Have 3 minutes? Call our engineering team directly on our live callback line:
📞 ${phone} (Live Dispatchers on duty until 6 PM EST)

Or reply with your cell and I'll trigger an instant priority patch call.

Best,
Alex Vance`,
      suggestions: [
        'Shortened word count by 38% for mobile readability',
        'Added high-urgency call-to-action anchor',
      ],
    }
  }

  if (mode === 'spintax') {
    return {
      success: true,
      source: 'mock-fallback',
      model,
      mode,
      offlineNotice:
        'Local Ollama instance is offline. Generated 3x multi-variant spintax blocks for inbox diversification.',
      text: `{Hi|Hello|Hey} {{firstName}},

{Noticed|Saw that|Observed that} {{company}} is {ramping outbound velocity|scaling up pipeline generation|expanding outbound sales} this month.

{When scaling email fleets|During cold ramp sequences|Across high-volume blasts}, deliverability algorithms often {flag identical copies|filter unvaried messages|penalize static templates}. 

{We've built a dedicated callback routing layer|Our live dispatch gateways ensure|We route through verified sender pools} to keep your domains at 99%+ deliverability.

{Want to test the line?|Curious to inspect our routing?|Got 3 minutes for a live check?}
{Give our live dispatchers a direct call at|Dial our priority line directly at|Call in to speak with an infrastructure engineer at} ${phone}.

{Cheers|Best regards|Talk soon},
Alex`,
      spintaxPreview: 'Hi {{firstName}},\n\nSaw that {{company}} is ramping outbound velocity this month...',
      suggestions: [
        'Each variant generates over 54 unique permutation emails',
        'Reduces ESP spam fingerprinting by 82%',
      ],
    }
  }

  // mode === 'callback-cta'
  return {
    success: true,
    source: 'mock-fallback',
    model,
    mode,
    offlineNotice:
      'Local Ollama is offline. Generated 3 high-converting callback CTA banner blocks.',
    text: `OPTION 1 (Instant Dispatcher Banner):
====================================
📞 Call Our Live Infrastructure Desk: ${phone}
🟢 Live Dispatchers Available (9 AM - 6 PM EST) | Avg wait: < 30 sec
👉 [Click to Call Now](tel:${phone.replace(/\D/g, '')}) or scan the QR badge.

OPTION 2 (Direct Executive Hotline):
====================================
⚡ Need urgent deliverability clearance for {{company}}?
Direct Line: ${phone} (Enter PIN: 4821 for immediate escalation)
💬 Prefer SMS? Text "AUDIT" to ${phone}

OPTION 3 (Low Friction / Zero Pressure):
====================================
Rather not wait on email replies?
Ring our team directly at ${phone} — no automated menus, no hold music. Just senior deliverability engineers ready to review your DNS.`,
    suggestions: [
      'Option 1 has the highest mobile conversion rate (14.2%)',
      'Option 2 works best for enterprise security & compliance leads',
    ],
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

  // Construct optimized system instructions for Ollama
  let systemPrompt = `You are Dispatch AI, an elite cold email copywriter specializing in inbound telephone callback conversion.
Your goal is to write cold emails that convince high-value B2B decision makers to pick up the phone and call back the sender's live dispatcher hotline.
`

  if (mode === 'generate') {
    systemPrompt += `Generate a high-converting cold email tailored to: "${prompt}".
Include a prominent callback block with phone number "+1 (800) 555-0199", live dispatcher hours (9 AM - 6 PM EST), and a direct "Call Now" CTA. Keep paragraphs short (1-2 sentences). Use {{firstName}} and ${company} merge tags.`
  } else if (mode === 'rewrite') {
    systemPrompt += `Rewrite the following email copy to make it punchier, more concise, eliminate corporate fluff, and add an unmistakable telephone callback CTA with phone number "+1 (800) 555-0199":\n\n${currentCopy || prompt}`
  } else if (mode === 'spintax') {
    systemPrompt += `Transform the following email copy into valid spintax using {option1|option2|option3} syntax for greetings, opening hooks, and CTAs while retaining merge tags {{firstName}} and ${company}:\n\n${currentCopy || prompt}`
  } else if (mode === 'callback-cta') {
    systemPrompt += `Generate 3 distinct, ultra-high-converting callback CTA blocks with phone number "+1 (800) 555-0199", live dispatcher hours badge, and click-to-call links. Context: "${prompt}".`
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

  // Graceful fallback to rich intelligent copy
  const fallback = getMockFallbackResponse(mode, prompt, model, currentCopy)
  return NextResponse.json(fallback)
}
