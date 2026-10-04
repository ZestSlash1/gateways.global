import test from 'node:test'
import assert from 'node:assert/strict'
import { getPersonaForMailbox } from './fleet-service'
import { interpolateVariables } from '@/lib/blast-utils'

test('Fleet Persona Interpolation in Campaigns', async (t) => {
  await t.test('formats persona fallback when no database row exists', async () => {
    const persona = await getPersonaForMailbox('sarah.jenkins@getgatewaysglobal.com')

    assert.equal(persona.sender_name, 'Sarah Jenkins')
    assert.equal(persona.sender_email, 'sarah.jenkins@getgatewaysglobal.com')
    assert.ok(persona.sender_title)
    assert.ok(persona.sender_signature.includes('Sarah Jenkins'))
  })

  await t.test('interpolates persona variables correctly in email copy', async () => {
    const persona = await getPersonaForMailbox('alex.turner@getgatewaysglobal.com')

    const subjectTemplate = 'Quick question for {{company}} from {{sender_name}}'
    const bodyTemplate = 'Hi {{firstName}},\n\nI noticed your work at {{company}}. Would love to connect.\n\n{{sender_signature}}'

    const leadData = {
      firstName: 'David',
      company: 'Acme Corp',
      ...persona,
    }

    const resolvedSubject = interpolateVariables(subjectTemplate, leadData)
    const resolvedBody = interpolateVariables(bodyTemplate, leadData)

    assert.equal(resolvedSubject, 'Quick question for Acme Corp from Alex Turner')
    assert.ok(resolvedBody.includes('Hi David,'))
    assert.ok(resolvedBody.includes('Acme Corp'))
    assert.ok(resolvedBody.includes('Alex Turner'))
  })
})
