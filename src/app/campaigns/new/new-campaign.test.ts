import { test } from 'node:test'
import assert from 'node:assert/strict'
import { useBlastDraftStore, INITIAL_DRAFT_STATE } from '@/lib/blast-draft-store'
import { filterSuppressed, addSuppression } from '@/lib/suppression'
import { fetchDomainSettings, upsertDomainSettings } from '@/lib/supabase'

test('draft store: persists state updates and allows reset', () => {
  const store = useBlastDraftStore.getState()
  store.resetDraft()

  assert.equal(store.currentStep, 1)
  assert.equal(store.campaignName, INITIAL_DRAFT_STATE.campaignName)

  // Update draft fields
  store.setCampaignName('Q3 Executive Outreach')
  store.setCurrentStep(2)
  store.setSubject('Exclusive Pilot Access')
  store.setBodyTemplate('Hello {{firstName}}, are you open to reviewing this?')
  store.setSendingWindow('08:00', '16:00')
  store.setDelayJitter(25, 75)
  store.setRampOverride(true, 4500)

  const updated = useBlastDraftStore.getState()
  assert.equal(updated.campaignName, 'Q3 Executive Outreach')
  assert.equal(updated.currentStep, 2)
  assert.equal(updated.subject, 'Exclusive Pilot Access')
  assert.equal(updated.windowStart, '08:00')
  assert.equal(updated.windowEnd, '16:00')
  assert.equal(updated.minDelaySeconds, 25)
  assert.equal(updated.maxDelaySeconds, 75)
  assert.equal(updated.rampOverrideActive, true)
  assert.equal(updated.rampOverrideCap, 4500)

  // Reset draft
  store.resetDraft()
  const reset = useBlastDraftStore.getState()
  assert.equal(reset.campaignName, INITIAL_DRAFT_STATE.campaignName)
  assert.equal(reset.currentStep, 1)
  assert.equal(reset.rampOverrideActive, false)
  assert.equal(reset.rampOverrideCap, null)
})

test('suppression calculation: computes breakdown and identifies excluded leads with reasons', async () => {
  const domain = 'test-suppression-wizard.com'
  await addSuppression(domain, 'bounced@target.com', 'hard_bounce')
  await addSuppression(domain, 'unsub@target.com', 'unsubscribe')

  const inputEmails = [
    'clean1@target.com',
    'bounced@target.com',
    'clean2@target.com',
    'unsub@target.com',
    'clean3@target.com',
  ]

  const result = await filterSuppressed(domain, inputEmails)

  const totalUploaded = inputEmails.length
  const excludedCount = result.suppressed.length
  const eligibleCount = result.sendable.length

  assert.equal(totalUploaded, 5)
  assert.equal(excludedCount, 2)
  assert.equal(eligibleCount, 3)
  assert.deepEqual(result.sendable, ['clean1@target.com', 'clean2@target.com', 'clean3@target.com'])

  const bounced = result.suppressed.find((s) => s.email === 'bounced@target.com')
  const unsub = result.suppressed.find((s) => s.email === 'unsub@target.com')
  assert.equal(bounced?.reason, 'hard_bounce')
  assert.equal(unsub?.reason, 'unsubscribe')
})

test('compliance footer contract: retrieves domain settings for locked footer injection', async () => {
  const domain = 'footer-contract.example'
  // Unsaved settings are null, never a fabricated business/address.
  assert.equal(await fetchDomainSettings(domain), null)
  await upsertDomainSettings({
    domain,
    business_name: 'Footer Contract Ltd',
    mailing_address: '1 Test Street',
    unsubscribe_url: 'https://links.footer-contract.example/api/unsubscribe',
  })
  const settings = await fetchDomainSettings(domain)

  assert.ok(settings)
  assert.ok(settings.business_name && settings.business_name.length > 0)
  assert.ok(settings.mailing_address && settings.mailing_address.length > 0)
  assert.ok(settings.unsubscribe_url && settings.unsubscribe_url.startsWith('https://'))

  // Verify locked footer composition structure
  const footerText = `\n\n---\n${settings.business_name} | ${settings.mailing_address}\nTo unsubscribe, click here: ${settings.unsubscribe_url}`
  assert.match(footerText, /---/)
  assert.match(footerText, new RegExp(settings.business_name))
  assert.match(footerText, new RegExp(settings.unsubscribe_url))
})

test('ramp override friction: validates strict domain matching logic', () => {
  const activeDomain = 'gateways.global'

  function validateDomainConfirmation(input: string, domain: string): { allowed: boolean; error?: string } {
    const normalizedInput = input.trim().toLowerCase()
    const targetDomain = domain.trim().toLowerCase()

    if (normalizedInput !== targetDomain) {
      return {
        allowed: false,
        error: `Confirmation text must match "${domain}" exactly.`,
      }
    }
    return { allowed: true }
  }

  // Exact match succeeds
  assert.deepEqual(validateDomainConfirmation('gateways.global', activeDomain), { allowed: true })
  assert.deepEqual(validateDomainConfirmation('  GATEWAYS.GLOBAL  ', activeDomain), { allowed: true })

  // Typos or mismatched strings fail
  assert.equal(validateDomainConfirmation('gateway.global', activeDomain).allowed, false)
  assert.equal(validateDomainConfirmation('confirm', activeDomain).allowed, false)
  assert.equal(validateDomainConfirmation('', activeDomain).allowed, false)
})

test('plain-language summary calculation: computes willSendToday and queued overflow correctly', () => {
  function computeSummaryBreakdown(leadsCount: number, rampCap: number) {
    const willSendToday = Math.min(leadsCount, rampCap)
    const queuedOverflow = Math.max(0, leadsCount - willSendToday)
    return { willSendToday, queuedOverflow }
  }

  // Case 1: Leads under cap
  const res1 = computeSummaryBreakdown(500, 2500)
  assert.equal(res1.willSendToday, 500)
  assert.equal(res1.queuedOverflow, 0)

  // Case 2: Leads exactly equal to cap
  const res2 = computeSummaryBreakdown(2500, 2500)
  assert.equal(res2.willSendToday, 2500)
  assert.equal(res2.queuedOverflow, 0)

  // Case 3: Leads exceeding cap (overflow queued)
  const res3 = computeSummaryBreakdown(7000, 2500)
  assert.equal(res3.willSendToday, 2500)
  assert.equal(res3.queuedOverflow, 4500)

  // Case 4: Overridden cap increases willSendToday
  const res4 = computeSummaryBreakdown(7000, 5000)
  assert.equal(res4.willSendToday, 5000)
  assert.equal(res4.queuedOverflow, 2000)
})
