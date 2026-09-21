import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToString } from 'react-dom/server'
import { CallbackPhoneBlock, DEFAULT_CALLBACK_SETTINGS } from '@/components/campaigns/CallbackPhoneBlock'
import { EmailContentStudio, INITIAL_EMAIL_BLOCKS } from '@/components/campaigns/EmailContentStudio'

test('callback block renders with no configured number', () => {
  const html = renderToString(<CallbackPhoneBlock settings={DEFAULT_CALLBACK_SETTINGS} />)
  assert.ok(html.length > 0)
  assert.ok(!html.includes('555-0199'))
})

test('email studio renders with zero blocks and empty defaults', () => {
  const html = renderToString(
    <EmailContentStudio
      blocks={INITIAL_EMAIL_BLOCKS}
      onBlocksChange={() => {}}
      subject=""
      onSubjectChange={() => {}}
      rawHtml=""
      onRawHtmlChange={() => {}}
      callbackPhoneSettings={DEFAULT_CALLBACK_SETTINGS}
      onCallbackPhoneChange={() => {}}
    />
  )
  assert.ok(html.length > 0)
  assert.ok(!html.includes('Alex Vance'))
  assert.ok(!html.includes('555-0199'))
})
