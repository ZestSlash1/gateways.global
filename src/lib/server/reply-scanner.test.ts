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

test('Reply Scanner: runInBatches processes items in chunks without exceeding batch limit', async () => {
  const { runInBatches, IMAP_BATCH_CONCURRENCY } = await import('./reply-scanner')
  assert.equal(IMAP_BATCH_CONCURRENCY, 10)

  const items = Array.from({ length: 25 }, (_, i) => i + 1)
  let activeConcurrency = 0
  let maxObservedConcurrency = 0

  const results = await runInBatches(items, 10, async (num) => {
    activeConcurrency++
    maxObservedConcurrency = Math.max(maxObservedConcurrency, activeConcurrency)
    // Small async tick
    await new Promise((resolve) => setTimeout(resolve, 5))
    activeConcurrency--
    return num * 2
  })

  assert.equal(results.length, 25)
  assert.equal(results[0], 2)
  assert.equal(results[24], 50)
  assert.ok(maxObservedConcurrency <= 10, `Expected max concurrency <= 10, got ${maxObservedConcurrency}`)
})
