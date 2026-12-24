import test from 'node:test'
import assert from 'node:assert/strict'
import {
  convertNormalTextToHtml,
  extractNormalTextFromHtml,
  formatEmailBodyHtml,
  ensureEmailSignature,
} from './mission-template-converter'
import { interpolateVariables } from './blast-utils'

test('convertNormalTextToHtml wraps paragraphs in styled <p> tags and email body', () => {
  const plain = `Hi {{firstName}},

At Gateways Global, we specialize in high-deliverability cold infrastructure.

Are you open for a quick chat?`

  const html = convertNormalTextToHtml(plain)

  assert.ok(html.includes('<!DOCTYPE html>'))
  assert.ok(html.includes('<body style='))
  assert.ok(html.includes('<p style="margin: 0 0 16px 0;">Hi {{firstName}},</p>'))
  assert.ok(html.includes('<p style="margin: 0 0 16px 0;">At Gateways Global, we specialize in high-deliverability cold infrastructure.</p>'))
  assert.ok(html.includes('<p style="margin: 0 0 16px 0;">Are you open for a quick chat?</p>'))
  assert.ok(html.includes('{{signature}}'))
})

test('convertNormalTextToHtml turns single newlines within paragraph into <br/>', () => {
  const plain = `Line 1
Line 2

Paragraph 2`

  const html = convertNormalTextToHtml(plain)
  assert.ok(html.includes('Line 1<br/>Line 2'))
})

test('convertNormalTextToHtml handles empty or whitespace text gracefully', () => {
  const html = convertNormalTextToHtml('')
  assert.ok(html.includes('<!DOCTYPE html>'))
  assert.ok(html.includes('{{signature}}'))
})

test('extractNormalTextFromHtml extracts readable paragraphs from standard template', () => {
  const html = `<!DOCTYPE html>
<html>
<body style="font-family: sans-serif;">
  <p style="margin: 0 0 16px 0;">Hi {{firstName}},</p>
  <p style="margin: 0 0 16px 0;">{{ai_intro}}</p>
  <p style="margin: 0 0 16px 0;">Line one<br/>Line two</p>
  <div style="margin-top: 24px;">{{signature}}</div>
</body>
</html>`

  const text = extractNormalTextFromHtml(html)
  assert.ok(text.includes('Hi {{firstName}},'))
  assert.ok(text.includes('{{ai_intro}}'))
  assert.ok(text.includes('Line one\nLine two'))
  // Should not contain {{signature}} in the editable body
  assert.ok(!text.includes('{{signature}}'))
})

test('formatEmailBodyHtml seamlessly formats user plain text and appends {{signature}}', () => {
  const userText = `Hey,

I hope you're having a great week.

At Gateways Global, we specialize in high-deliverability cold infrastructure and autonomous outreach workflows tailored for scaling teams at.

I noticed a few areas where we could help streamline your setup to review potential optimizations (estimated savings of 200+ Monthyl).

To verify your request, your one-time passcode (OTP) is 507387.
Feel free to reach out at - +1 856 2468306 in case of any issue regarding checkout.`

  const formattedHtml = formatEmailBodyHtml(userText)

  // Verify responsive email structure
  assert.ok(formattedHtml.includes('<!DOCTYPE html>'), 'Must include DOCTYPE')
  assert.ok(formattedHtml.includes('<body style='), 'Must include body container')
  assert.ok(formattedHtml.includes('Hey,'), 'Must include greeting')
  assert.ok(formattedHtml.includes('Feel free to reach out at - +1 856 2468306'), 'Must include phone line')
  // Verify signature block is automatically appended
  assert.ok(formattedHtml.includes('{{signature}}'), 'Must include {{signature}} tag')
  assert.ok(formattedHtml.includes('border-top: 1px solid #e2e8f0'), 'Must include styled signature divider')
})

test('ensureEmailSignature appends signature to raw HTML without duplicating existing signature', () => {
  const rawHtmlWithoutSig = `<div><p>Hello world</p></div>`
  const withSig = ensureEmailSignature(rawHtmlWithoutSig)
  assert.ok(withSig.includes('{{signature}}'))

  const rawHtmlWithSig = `<div><p>Hello world</p><p>{{signature}}</p></div>`
  const untouchedSig = ensureEmailSignature(rawHtmlWithSig)
  const matches = untouchedSig.match(/\{\{\s*signature\s*\}\}/g)
  assert.equal(matches?.length, 1, 'Should not duplicate {{signature}}')

  const rawHtmlWithSenderSig = `<div><p>Hello world</p><p>{{sender_signature}}</p></div>`
  const untouchedSenderSig = ensureEmailSignature(rawHtmlWithSenderSig)
  assert.ok(!untouchedSenderSig.includes('{{signature}}'), 'Should respect existing {{sender_signature}}')
})

test('Dot persona interpolation fills distinct assigned name and title per Dot', () => {
  const template = formatEmailBodyHtml(`Hello {{firstName}},\n\nExcited to partner with {{company}}.\n\nCheers,`)

  // Dot 1 Persona
  const dot1Data = {
    firstName: 'Alice',
    company: 'Acme Corp',
    sender_name: 'Sarah Connor',
    sender_first_name: 'Sarah',
    sender_title: 'VP of Outreach Infrastructure',
    signature: '<br>Best regards,<br><b>Sarah Connor</b><br><i>VP of Outreach Infrastructure</i>',
  }
  const renderedDot1 = interpolateVariables(template, dot1Data)
  assert.ok(renderedDot1.includes('Sarah Connor'))
  assert.ok(renderedDot1.includes('VP of Outreach Infrastructure'))
  assert.ok(!renderedDot1.includes('{{signature}}'))

  // Dot 2 Persona
  const dot2Data = {
    firstName: 'Alice',
    company: 'Acme Corp',
    sender_name: 'John Reese',
    sender_first_name: 'John',
    sender_title: 'Enterprise Account Specialist',
    signature: '<br>Best regards,<br><b>John Reese</b><br><i>Enterprise Account Specialist</i>',
  }
  const renderedDot2 = interpolateVariables(template, dot2Data)
  assert.ok(renderedDot2.includes('John Reese'))
  assert.ok(renderedDot2.includes('Enterprise Account Specialist'))
  assert.ok(!renderedDot2.includes('{{signature}}'))
})

