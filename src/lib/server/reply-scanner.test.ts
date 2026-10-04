import test from 'node:test'
import assert from 'node:assert/strict'
import {
  classifyReplyIntent,
  isAutoResponder,
  type InboundEmailMessage,
} from './reply-scanner'

test('Reply Scanner: isAutoResponder', () => {
  assert.equal(
    isAutoResponder({
      subject: 'Automatic reply: Out of Office until Monday',
      headers: {},
      text: 'I am currently away from my desk.',
    }),
    true
  )

  assert.equal(
    isAutoResponder({
      subject: 'Re: Quick question',
      headers: { 'auto-submitted': 'auto-replied' },
      text: 'Out of office.',
    }),
    true
  )

  assert.equal(
    isAutoResponder({
      subject: 'Re: Quick question',
      headers: {},
      text: 'Thanks, what does your pricing look like?',
    }),
    false
  )
})

test('Reply Scanner: classifyReplyIntent', () => {
  const unsubMsg: InboundEmailMessage = {
    from: 'prospect@acme.com',
    to: 'sarah@getgatewaysglobal.com',
    subject: 'Re: Collaboration',
    text: 'Please remove me from your mailing list and unsubscribe.',
    headers: {},
  }
  assert.equal(classifyReplyIntent(unsubMsg), 'unsubscribe')

  const positiveMsg: InboundEmailMessage = {
    from: 'ceo@bigcorp.com',
    to: 'sarah@getgatewaysglobal.com',
    subject: 'Re: Partnership',
    text: 'This sounds interesting. What are your pricing plans? Can we set up a quick demo this week?',
    headers: {},
  }
  assert.equal(classifyReplyIntent(positiveMsg), 'positive_lead')

  const oofMsg: InboundEmailMessage = {
    from: 'lead@corp.com',
    to: 'sarah@getgatewaysglobal.com',
    subject: 'Out of Office Re: Cold Outreach',
    text: 'I will be returning on the 10th.',
    headers: {},
  }
  assert.equal(classifyReplyIntent(oofMsg), 'auto_responder')

  const generalMsg: InboundEmailMessage = {
    from: 'info@startup.io',
    to: 'sarah@getgatewaysglobal.com',
    subject: 'Re: Question',
    text: 'Who gave you my email address?',
    headers: {},
  }
  assert.equal(classifyReplyIntent(generalMsg), 'neutral_query')
})
