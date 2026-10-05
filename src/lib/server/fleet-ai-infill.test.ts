import test, { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  renderMissionHtml,
  type InfillContext,
} from './fleet-ai-infill'

describe('AI Dynamic Infill Personalization', () => {
  it('replaces standard merge tags correctly', async () => {
    const html = '<p>Hi {{firstName}} {{lastName}}, saw your work at {{company}} as {{jobTitle}}.</p><div>{{signature}}</div>'
    const context: InfillContext = {
      lead: {
        firstName: 'Sarah',
        lastName: 'Connor',
        company: 'Cyberdyne',
        jobTitle: 'Security Lead',
        email: 'sarah@cyberdyne.io',
      },
      persona: {
        displayName: 'Alex Rivers',
        title: 'BDR',
        signatureHtml: '<b>Alex Rivers</b><br>Sales Lead',
      },
    }

    const rendered = await renderMissionHtml(html, context)
    assert.match(rendered, /Hi Sarah Connor, saw your work at Cyberdyne as Security Lead\./)
    assert.match(rendered, /<div><b>Alex Rivers<\/b><br>Sales Lead<\/div>/)
  })

  it('uses fallbacks for missing standard lead attributes', async () => {
    const html = '<p>Hi {{firstName}}, hope all is well at {{company}}.</p>'
    const context: InfillContext = {
      lead: {
        email: 'unknown@example.com',
      },
    }

    const rendered = await renderMissionHtml(html, context)
    assert.match(rendered, /Hi there, hope all is well at your company\./)
  })

  it('inserts AI generated intro when generator succeeds within timeout', async () => {
    const html = '<div class="body"><p>{{ai_intro}}</p><p>Would love to demo our platform.</p></div>'
    const context: InfillContext = {
      lead: {
        firstName: 'Elena',
        company: 'Vanguard',
        jobTitle: 'Head of Growth',
        email: 'elena@vanguard.com',
      },
      aiPrompt: 'Mention their rapid growth in fintech.',
      aiGenerator: async (prompt, ctx) => {
        assert.equal(ctx.company, 'Vanguard')
        assert.equal(ctx.jobTitle, 'Head of Growth')
        return 'Noticed Vanguard’s impressive market expansion this quarter.'
      },
    }

    const rendered = await renderMissionHtml(html, context)
    assert.match(rendered, /<div class="body"><p>Noticed Vanguard’s impressive market expansion this quarter\.<\/p>/)
  })

  it('falls back to aiFallbackText when AI generator exceeds 3-second timeout', async () => {
    const html = '<p>{{ai_intro}}</p>'
    const context: InfillContext = {
      lead: {
        firstName: 'Marcus',
        company: 'Apex',
      },
      aiFallbackText: 'I noticed your team at Apex and wanted to reach out.',
      timeoutMs: 50, // Short timeout for test speed
      aiGenerator: async () => {
        await new Promise((resolve) => setTimeout(resolve, 200))
        return 'Too late to be included'
      },
    }

    const rendered = await renderMissionHtml(html, context)
    assert.equal(rendered, '<p>I noticed your team at Apex and wanted to reach out.</p>')
  })

  it('falls back to default fallback when AI generator throws an error', async () => {
    const html = '<p>{{ai_hook}}</p>'
    const context: InfillContext = {
      lead: {
        firstName: 'Dave',
      },
      aiGenerator: async () => {
        throw new Error('LLM rate limit reached')
      },
    }

    const rendered = await renderMissionHtml(html, context)
    assert.equal(rendered, '<p>I came across your profile and wanted to connect directly.</p>')
  })

  it('preserves complex HTML structures, inline styles, and doctype intact', async () => {
    const complexHtml = `
<!DOCTYPE html>
<html>
  <head><style>.btn { color: #fff; background: #000; }</style></head>
  <body style="margin: 0; font-family: sans-serif;">
    <div style="padding: 20px;">
      <h1>Hello, {{firstName}}!</h1>
      <p>{{ai_intro}}</p>
      <a href="https://example.com" class="btn">View Details</a>
    </div>
  </body>
</html>`.trim()

    const context: InfillContext = {
      lead: { firstName: 'Sam' },
      aiFallbackText: 'Reaching out following your recent update.',
    }

    const rendered = await renderMissionHtml(complexHtml, context)
    assert.match(rendered, /<!DOCTYPE html>/)
    assert.match(rendered, /<style>\.btn \{ color: #fff; background: #000; \}<\/style>/)
    assert.match(rendered, /<h1>Hello, Sam!<\/h1>/)
    assert.match(rendered, /<p>Reaching out following your recent update\.<\/p>/)
    assert.match(rendered, /<a href="https:\/\/example\.com" class="btn">View Details<\/a>/)
  })

  it('replaces customizable fields like date, amount, and arbitrary custom variables', async () => {
    const html = '<p>Hi {{firstName}}, we scheduled your review for {{date}} with investment of {{amount}}. Offer code: {{offer}}.</p>'
    const context: InfillContext = {
      lead: {
        firstName: 'Jordan',
      },
      customVariables: {
        date: 'Thursday, Oct 15 at 3:00 PM EST',
        amount: '$12,500',
        offer: 'Q4-DISPATCH-50',
      },
    }

    const rendered = await renderMissionHtml(html, context)
    assert.match(rendered, /Thursday, Oct 15 at 3:00 PM EST/)
    assert.match(rendered, /\$12,500/)
    assert.match(rendered, /Q4-DISPATCH-50/)
  })

  it('incorporates Dot learning profile insights into the prompt passed to AI generator', async () => {
    const html = '<p>Hi {{firstName}}. {{ai_intro}}</p>'
    let receivedPrompt = ''

    const context: InfillContext = {
      lead: { firstName: 'Taylor' },
      learningProfile: {
        dotId: 'dot-taylor',
        learningLevel: 3,
        insightsCount: 4,
        totalRepliesAnalyzed: 18,
        positiveRepliesCount: 6,
        objectionsCount: 2,
        topPositiveHooks: ['Low latency infrastructure guarantees'],
        objectionAvoidancePatterns: ['Never promise unlimited scale without SLA'],
        summaryText: 'Level 3 autonomous agent',
      },
      aiGenerator: async (prompt) => {
        receivedPrompt = prompt
        return 'Noticed your team is scaling infrastructure rapidly.'
      },
    }

    const rendered = await renderMissionHtml(html, context)
    assert.match(rendered, /Noticed your team is scaling infrastructure rapidly\./)
    assert.match(receivedPrompt, /Low latency infrastructure guarantees/)
    assert.match(receivedPrompt, /Never promise unlimited scale without SLA/)
  })
})

