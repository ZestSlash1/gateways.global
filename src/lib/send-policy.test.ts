import { test } from 'node:test'
import assert from 'node:assert/strict'
import { feedbackIdHeader, isMicrosoftConsumerAddress, skipMicrosoftConsumer } from './send-policy'

test('isMicrosoftConsumerAddress: Outlook.com/Hotmail/Live/MSN, regional variants included', () => {
  for (const e of ['a@outlook.com', 'b@HOTMAIL.com', 'c@live.com', 'd@msn.com', 'e@hotmail.co.uk', 'f@outlook.de', 'g@live.com.au', 'h@windowslive.com']) {
    assert.equal(isMicrosoftConsumerAddress(e), true, e)
  }
})

test('isMicrosoftConsumerAddress: business domains and look-alikes are not Microsoft consumer mail', () => {
  for (const e of ['a@gmail.com', 'b@company.com', 'c@outlookindia.com', 'd@mail.outlook.com', 'e@livenation.com', 'f@hotmail-support.net', '']) {
    assert.equal(isMicrosoftConsumerAddress(e), false, e)
  }
})

test('skipMicrosoftConsumer: on unless MICROSOFT_CONSUMER_SEND=1', () => {
  const orig = process.env.MICROSOFT_CONSUMER_SEND
  try {
    delete process.env.MICROSOFT_CONSUMER_SEND
    assert.equal(skipMicrosoftConsumer(), true)
    process.env.MICROSOFT_CONSUMER_SEND = '1'
    assert.equal(skipMicrosoftConsumer(), false)
  } finally {
    if (orig === undefined) delete process.env.MICROSOFT_CONSUMER_SEND
    else process.env.MICROSOFT_CONSUMER_SEND = orig
  }
})

test('feedbackIdHeader: four colon-separated fields, no stray colons, constant sender id last', () => {
  const v = feedbackIdHeader('fa1e684a-1234-5678-9abc-def012345678', 'Alex@getgatewaysglobal.net')
  assert.equal(v, 'fa1e684a-123:alex:getgatewaysglobal.net:conduit')
  assert.equal(v.split(':').length, 4)
  assert.equal(feedbackIdHeader('', ''), 'none:none:none:conduit')
  assert.equal(feedbackIdHeader('a:b', 'x:y@d.com').split(':').length, 4)
})
