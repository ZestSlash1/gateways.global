import test from 'node:test'
import assert from 'node:assert/strict'
import {
  shouldShowFirstRunChecklist,
  calculateChecklistSteps,
} from '../../lib/first-run'
import { useCampaignStore } from '../../lib/campaign-store'

test('First-Run Checklist: visibility logic based on totalSent and preview mode', () => {
  // Visible when totalSent === 0 and previewMode is false
  assert.equal(shouldShowFirstRunChecklist(0, false), true)

  // Hidden when totalSent > 0 and previewMode is false
  assert.equal(shouldShowFirstRunChecklist(1, false), false)
  assert.equal(shouldShowFirstRunChecklist(500, false), false)
  assert.equal(shouldShowFirstRunChecklist(14820, false), false)

  // Visible when preview mode is forced on even if totalSent > 0
  assert.equal(shouldShowFirstRunChecklist(14820, true), true)
  assert.equal(shouldShowFirstRunChecklist(0, true), true)
})

test('First-Run Checklist: Step 1 reflects mailbox connection state', () => {
  // 0 mailboxes -> step 1 is pending
  const noMailboxState = calculateChecklistSteps({
    mailboxCount: 0,
    dnsVerified: true,
    testEmailSent: false,
  })
  const step1NoMailbox = noMailboxState.steps.find((s) => s.id === 'connect_mailbox')
  assert.ok(step1NoMailbox)
  assert.equal(step1NoMailbox.status, 'pending')
  assert.equal(step1NoMailbox.actionHref, '/manage')

  // >= 1 mailbox -> step 1 is completed
  const withMailboxState = calculateChecklistSteps({
    mailboxCount: 2,
    dnsVerified: true,
    testEmailSent: false,
  })
  const step1WithMailbox = withMailboxState.steps.find((s) => s.id === 'connect_mailbox')
  assert.ok(step1WithMailbox)
  assert.equal(step1WithMailbox.status, 'completed')
})

test('First-Run Checklist: Step 2 reflects DNS verification state', () => {
  // DNS not verified -> step 2 is pending
  const pendingDnsState = calculateChecklistSteps({
    mailboxCount: 1,
    dnsVerified: false,
    testEmailSent: false,
  })
  const step2Pending = pendingDnsState.steps.find((s) => s.id === 'verify_dns')
  assert.ok(step2Pending)
  assert.equal(step2Pending.status, 'pending')
  assert.equal(step2Pending.actionHref, '/manage#health')

  // DNS verified -> step 2 is completed
  const verifiedDnsState = calculateChecklistSteps({
    mailboxCount: 1,
    dnsVerified: true,
    testEmailSent: false,
  })
  const step2Verified = verifiedDnsState.steps.find((s) => s.id === 'verify_dns')
  assert.ok(step2Verified)
  assert.equal(step2Verified.status, 'completed')
})

test('First-Run Checklist: Step 3 test send completion triggers Step 4 automated unlock', () => {
  // When mailboxes (Step 1) and DNS (Step 2) are ready, but no test email sent (Step 3)
  const preTestState = calculateChecklistSteps({
    mailboxCount: 3,
    dnsVerified: true,
    testEmailSent: false,
  })
  const step3Pending = preTestState.steps.find((s) => s.id === 'send_test_email')
  const step4Locked = preTestState.steps.find((s) => s.id === 'ramp_auto_start')

  assert.ok(step3Pending)
  assert.ok(step4Locked)
  assert.equal(step3Pending.status, 'pending')
  assert.equal(step4Locked.status, 'locked')
  assert.equal(preTestState.allPrerequisitesMet, false)
  assert.equal(preTestState.completionCount, 2)
  assert.equal(preTestState.progressPercent, 50)

  // Once test email is sent (Step 3 completed), Step 4 automatically unlocks/completes
  const postTestState = calculateChecklistSteps({
    mailboxCount: 3,
    dnsVerified: true,
    testEmailSent: true,
  })
  const step3Complete = postTestState.steps.find((s) => s.id === 'send_test_email')
  const step4Unlocked = postTestState.steps.find((s) => s.id === 'ramp_auto_start')

  assert.ok(step3Complete)
  assert.ok(step4Unlocked)
  assert.equal(step3Complete.status, 'completed')
  assert.equal(step4Unlocked.status, 'completed')
  assert.equal(postTestState.allPrerequisitesMet, true)
  assert.equal(postTestState.completionCount, 4)
  assert.equal(postTestState.progressPercent, 100)
})

test('First-Run Checklist: Step 4 remains locked if any prerequisite is missing', () => {
  // Missing mailboxes, but DNS and test email pass
  const missingMailboxes = calculateChecklistSteps({
    mailboxCount: 0,
    dnsVerified: true,
    testEmailSent: true,
  })
  assert.equal(missingMailboxes.steps.find((s) => s.id === 'ramp_auto_start')?.status, 'locked')
  assert.equal(missingMailboxes.allPrerequisitesMet, false)

  // Missing DNS, but mailboxes and test email pass
  const missingDns = calculateChecklistSteps({
    mailboxCount: 2,
    dnsVerified: false,
    testEmailSent: true,
  })
  assert.equal(missingDns.steps.find((s) => s.id === 'ramp_auto_start')?.status, 'locked')
  assert.equal(missingDns.allPrerequisitesMet, false)
})

test('First-Run Checklist: useCampaignStore integrates test send and preview toggle state', async () => {
  const store = useCampaignStore.getState()

  // Test send email dispatch helper
  assert.equal(typeof store.sendTestEmail, 'function')
  assert.equal(typeof store.setTestEmailSent, 'function')
  assert.equal(typeof store.setFirstRunPreviewMode, 'function')
  assert.equal(typeof store.setTotalSent, 'function')

  // Toggle preview mode
  store.setFirstRunPreviewMode(true)
  assert.equal(useCampaignStore.getState().firstRunPreviewMode, true)

  // Dispatch test email
  const res = await store.sendTestEmail('founder@acme.com')
  assert.equal(res.success, true)
  assert.ok(res.messageId.startsWith('msg-'))
  assert.equal(useCampaignStore.getState().testEmailSent, true)

  // Reset test email state
  store.setTestEmailSent(false)
  assert.equal(useCampaignStore.getState().testEmailSent, false)

  // Change totalSent
  store.setTotalSent(0)
  assert.equal(useCampaignStore.getState().stats.totalSent, 0)
  assert.equal(shouldShowFirstRunChecklist(useCampaignStore.getState().stats.totalSent, false), true)

  store.setTotalSent(100)
  assert.equal(useCampaignStore.getState().stats.totalSent, 100)
  assert.equal(shouldShowFirstRunChecklist(useCampaignStore.getState().stats.totalSent, false), false)

  // Cleanup store state
  store.setFirstRunPreviewMode(false)
  store.setTotalSent(14820)
})
