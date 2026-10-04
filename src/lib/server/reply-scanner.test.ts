import test from 'node:test'
import assert from 'node:assert/strict'
import {
  classifyReply,
  newReplyText,
  type ReplyInput,
} from '@/lib/reply-classifier'

test('Reply Scanner / Classifier: auto responders', () => {
  assert.equal(
    classifyReply({
      subject: 'Automatic reply: Out of Office until Monday',
      headers: {},
      text: 'I am currently away from my desk.',
    }),
    'auto'
  )

  assert.equal(
    classifyReply({
      subject: 'Re: Quick question',
      headers: { 'auto-submitted': 'auto-replied' },
      text: 'Out of office.',
    }),
    'auto'
  )

  assert.equal(
    classifyReply({
      subject: 'Re: Quick question',
      headers: {},
      text: 'Thanks, what does your pricing look like?',
    }),
    'human'
  )
})

test('Reply Scanner / Classifier: intent classification', () => {
  const unsubMsg: ReplyInput = {
    subject: 'Re: Collaboration',
    text: 'Please remove me from your mailing list and unsubscribe.',
    headers: {},
  }
  assert.equal(classifyReply(unsubMsg), 'unsubscribe')

  const positiveMsg: ReplyInput = {
    subject: 'Re: Partnership',
    text: 'This sounds interesting. What are your pricing plans? Can we set up a quick demo this week?',
    headers: {},
  }
  assert.equal(classifyReply(positiveMsg), 'human')

  const oofMsg: ReplyInput = {
    subject: 'Out of Office Re: Cold Outreach',
    text: 'I will be back in the office next Tuesday.',
    headers: {},
  }
  assert.equal(classifyReply(oofMsg), 'auto')
})

test('Reply Scanner / Classifier: newReplyText cuts quote headers', () => {
  const body = `Sounds great, let's chat tomorrow.

On Mon, Oct 5, 2026 at 10:00 AM Sarah Jenkins <sarah@getgatewaysglobal.com> wrote:
> Hi John,
> Hope you are doing well!`

  const parsed = newReplyText(body)
  assert.equal(parsed, "Sounds great, let's chat tomorrow.")
})
