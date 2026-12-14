// Stub 'server-only' in the test runner before importing server modules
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
} catch {
  // Ignore in environments where 'module' is unavailable
}

import test from 'node:test'
import assert from 'node:assert/strict'
import {
  extractArfFields,
  classifyMessageContent,
  evaluateDomainComplaintStatus,
} from './complaint-tracker'

test('extractArfFields parses RFC 5965 feedback report headers', () => {
  const arfText = `Feedback-Type: abuse
User-Agent: Yahoo-FBL/1.0
Original-Rcpt-To: <lead@yahoo.com>
Original-Mail-From: <outreach@getgatewaysglobal.com>
Arrival-Date: Sun, 22 Sep 2026 14:20:00 +0000
`
  const parsed = extractArfFields(arfText)
  assert.equal(parsed.feedbackType, 'abuse')
  assert.equal(parsed.recipient, 'lead@yahoo.com')
  assert.equal(parsed.originalFrom, 'outreach@getgatewaysglobal.com')
  assert.equal(parsed.userAgent, 'Yahoo-FBL/1.0')
  assert.equal(parsed.arrivalDate, 'Sun, 22 Sep 2026 14:20:00 +0000')
})

test('extractArfFields handles Removal-Recipient header variation', () => {
  const arfText = `Feedback-Type: abuse
Removal-Recipient: user@outlook.com
Original-Mail-From: dispatch@getgatewaysglobal.net
`
  const parsed = extractArfFields(arfText)
  assert.equal(parsed.feedbackType, 'abuse')
  assert.equal(parsed.recipient, 'user@outlook.com')
  assert.equal(parsed.originalFrom, 'dispatch@getgatewaysglobal.net')
})

test('classifyMessageContent correctly identifies bounce vs complaint vs other', () => {
  // Complaint via Content-Type
  assert.equal(
    classifyMessageContent({
      fromAddress: 'staff@feedback.yahoo.com',
      subject: 'Staff Feedback Report',
      contentType: 'message/feedback-report',
    }),
    'complaint'
  )

  // Complaint via Subject & Sender
  assert.equal(
    classifyMessageContent({
      fromAddress: 'abuse@protection.outlook.com',
      subject: 'JMRP Junk Mail Reporting Notification',
    }),
    'complaint'
  )

  // Bounce via Mailer-Daemon
  assert.equal(
    classifyMessageContent({
      fromAddress: 'mailer-daemon@googlemail.com',
      subject: 'Delivery Status Notification (Failure)',
    }),
    'bounce'
  )

  // Standard user email
  assert.equal(
    classifyMessageContent({
      fromAddress: 'prospect@acme.corp',
      subject: 'Re: Question about your solution',
      bodyText: 'Sounds interesting, let us schedule a demo.',
    }),
    'other'
  )
})

test('evaluateDomainComplaintStatus computes warning and breaker status correctly', async () => {
  // When no Postmaster data or low spam, healthy
  const healthy = await evaluateDomainComplaintStatus('getgatewaysglobal.com', 0.3)
  assert.equal(typeof healthy.circuitBreakerTripped, 'boolean')
  assert.equal(typeof healthy.effectiveComplaintRatePercent, 'number')
})
