import { test } from 'node:test'
import assert from 'node:assert/strict'

// Stub server-only
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('module')
  const origRequire = mod.prototype.require
  mod.prototype.require = function (path: string) {
    if (path === 'server-only') {
      return {}
    }
    return origRequire.apply(this, arguments)
  }
} catch {}

import { scanContentQuality } from './content-quality-scanner'

test('Content Quality Scanner: grades clean personalized cold email with Grade A', () => {
  const result = scanContentQuality({
    subject: 'Quick question regarding payment settlement for {{company}}',
    bodyText: 'Hi {{firstName}},\n\nI noticed you manage cross-border payment operations at {{company}}. We recently helped similar teams streamline merchant processing.\n\nWould you be open to a brief 5-minute chat next Tuesday?\n\nBest,\nAlex\n\nUnsubscribe: {{UnsubscribeURL}}',
  })

  assert.equal(result.isSafe, true)
  assert.equal(result.grade, 'A')
  assert.equal(result.score, 100)
  assert.equal(result.issues.length, 0)
  assert.equal(result.stats.hasPersonalization, true)
  assert.equal(result.stats.linkCount, 0)
})

test('Content Quality Scanner: flags ALL CAPS subject line', () => {
  const result = scanContentQuality({
    subject: 'URGENT: IMPORTANT NOTIFICATION FOR YOU',
    bodyText: 'Hi {{firstName}}, please review our proposal at your earliest convenience.',
  })

  assert.equal(result.isSafe, false)
  const capsIssue = result.issues.find((i) => i.type === 'subject_caps')
  assert.ok(capsIssue)
  assert.equal(capsIssue.severity, 'high')
})

test('Content Quality Scanner: flags fake "Re:" thread prefix', () => {
  const result = scanContentQuality({
    subject: 'Re: our previous discussion',
    bodyText: 'Hi {{firstName}}, just following up on our proposal.',
  })

  assert.equal(result.isSafe, false)
  const fakeThread = result.issues.find((i) => i.type === 'subject_fake_thread')
  assert.ok(fakeThread)
  assert.equal(fakeThread.severity, 'high')
})

test('Content Quality Scanner: flags excessive links and missing personalization', () => {
  const result = scanContentQuality({
    subject: 'Check out our products',
    bodyHtml: '<p>Click <a href="https://example.com/1">here</a> and <a href="https://example.com/2">here</a> and <a href="https://example.com/3">here</a> and <a href="https://example.com/4">here</a></p>',
  })

  assert.equal(result.isSafe, false)
  const linkIssue = result.issues.find((i) => i.type === 'excessive_links')
  const tokenIssue = result.issues.find((i) => i.type === 'missing_personalization')
  assert.ok(linkIssue)
  assert.ok(tokenIssue)
})


test('Content Quality Scanner: blocks deceptive OTP and callback lures with high severity', () => {
  const result = scanContentQuality({
    subject: 'Quick chat regarding your checkout / setup optimization',
    bodyHtml:
      '<p>Hi {{firstName}},</p><p>To verify your request, your one-time passcode (OTP) is 507387.<br/>Feel free to reach out at - +1 856 2468306 in case of any issue regarding checkout.</p><p><a href="{{UnsubscribeURL}}">Unsubscribe</a></p>',
  })

  assert.equal(result.isSafe, false)
  const deceptive = result.issues.find((i) => i.type === 'deceptive_otp_or_callback')
  assert.ok(deceptive, 'Expected deceptive_otp_or_callback issue to be flagged')
  assert.equal(deceptive.severity, 'high')
})

test('Content Quality Scanner: warns when {{UnsubscribeURL}} tag is omitted from body', () => {
  const withoutTag = scanContentQuality({
    subject: 'Quick question for {{company}}',
    bodyText: 'Hi {{firstName}}, would you be open to a quick 5-minute chat next week?',
  })
  const missingUnsub = withoutTag.issues.find((i) => i.type === 'missing_unsubscribe_tag')
  assert.ok(missingUnsub, 'Expected missing_unsubscribe_tag low-severity warning')
  assert.equal(missingUnsub.severity, 'low')
  assert.equal(withoutTag.isSafe, true, 'Low-severity warning should not block if score >= 70')

  const withTag = scanContentQuality({
    subject: 'Quick question for {{company}}',
    bodyText: 'Hi {{firstName}}, would you be open to a quick 5-minute chat next week?\n\nUnsubscribe: {{UnsubscribeURL}}',
  })
  assert.equal(withTag.issues.find((i) => i.type === 'missing_unsubscribe_tag'), undefined)
})
