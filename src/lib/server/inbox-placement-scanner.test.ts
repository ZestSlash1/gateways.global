import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  classifyFolder,
  getProviderFolders,
  normalizeProvider,
  calculatePlacementMetrics,
  type SeedPlacementResult,
} from '@/lib/server/inbox-placement-scanner'

describe('Phase 2.3: Inbox Placement Scanner & Metrics', () => {
  describe('Folder Name Classification & Normalization', () => {
    it('correctly classifies standard inbox folders', () => {
      assert.strictEqual(classifyFolder('INBOX'), 'inbox')
      assert.strictEqual(classifyFolder('inbox'), 'inbox')
      assert.strictEqual(classifyFolder(' Inbox '), 'inbox')
    })

    it('correctly classifies major provider spam folders', () => {
      // Gmail
      assert.strictEqual(classifyFolder('[Gmail]/Spam'), 'spam')
      assert.strictEqual(classifyFolder('[Gmail]/Junk'), 'spam')
      // Outlook
      assert.strictEqual(classifyFolder('Junk Email'), 'spam')
      assert.strictEqual(classifyFolder('junk'), 'spam')
      // Yahoo
      assert.strictEqual(classifyFolder('Bulk Mail'), 'spam')
      assert.strictEqual(classifyFolder('bulk'), 'spam')
      // Generic
      assert.strictEqual(classifyFolder('Spam'), 'spam')
    })

    it('classifies non-spam, non-inbox folders as other', () => {
      assert.strictEqual(classifyFolder('Archive'), 'other')
      assert.strictEqual(classifyFolder('Sent'), 'other')
      assert.strictEqual(classifyFolder('Trash'), 'other')
      assert.strictEqual(classifyFolder('Drafts'), 'other')
    })

    it('returns correct candidate folders per provider', () => {
      const gmailFolders = getProviderFolders('Gmail')
      assert.ok(gmailFolders.inbox.includes('INBOX'))
      assert.ok(gmailFolders.spam.includes('[Gmail]/Spam'))

      const outlookFolders = getProviderFolders('Outlook')
      assert.ok(outlookFolders.inbox.includes('INBOX'))
      assert.ok(outlookFolders.spam.includes('Junk Email'))

      const yahooFolders = getProviderFolders('Yahoo')
      assert.ok(yahooFolders.inbox.includes('INBOX'))
      assert.ok(yahooFolders.spam.includes('Bulk Mail'))
    })

    it('normalizes provider name strings', () => {
      assert.strictEqual(normalizeProvider('gmail'), 'Gmail')
      assert.strictEqual(normalizeProvider('Google Workspace'), 'Gmail')
      assert.strictEqual(normalizeProvider('microsoft'), 'Outlook')
      assert.strictEqual(normalizeProvider('Office365'), 'Outlook')
      assert.strictEqual(normalizeProvider('yahoo!'), 'Yahoo')
    })
  })

  describe('Placement Percentage Calculations & Groupings', () => {
    it('returns "No seed accounts configured" when pool is empty', () => {
      const res = calculatePlacementMetrics([], false)
      assert.strictEqual(res.status, 'no_seeds')
      assert.strictEqual(res.overallPercentage, null)
      assert.strictEqual(res.totalChecked, 0)
      assert.strictEqual(res.displayString, 'No seed accounts configured')
    })

    it('returns "Pending" when seed pool exists but scan has not completed', () => {
      const res = calculatePlacementMetrics([], true)
      assert.strictEqual(res.status, 'pending')
      assert.strictEqual(res.overallPercentage, null)
      assert.strictEqual(res.totalChecked, 0)
      assert.strictEqual(res.displayString, 'Pending')
    })

    it('handles zero seed check case (all not_found)', () => {
      const results: SeedPlacementResult[] = [
        {
          campaign_id: 'camp-1',
          seed_account_id: 'seed-1',
          provider: 'Gmail',
          landed_in: 'not_found',
          checked_at: new Date().toISOString(),
        },
      ]
      const res = calculatePlacementMetrics(results, true)
      assert.strictEqual(res.status, 'pending')
      assert.strictEqual(res.overallPercentage, null)
    })

    it('calculates placement percentage and sample size correctly with mixed outcomes', () => {
      const now = new Date().toISOString()
      const results: SeedPlacementResult[] = [
        { campaign_id: 'c1', seed_account_id: 'g1', provider: 'Gmail', landed_in: 'inbox', checked_at: now },
        { campaign_id: 'c1', seed_account_id: 'g2', provider: 'Gmail', landed_in: 'inbox', checked_at: now },
        { campaign_id: 'c1', seed_account_id: 'o1', provider: 'Outlook', landed_in: 'inbox', checked_at: now },
        { campaign_id: 'c1', seed_account_id: 'o2', provider: 'Outlook', landed_in: 'spam', checked_at: now },
      ]

      const res = calculatePlacementMetrics(results, true)
      assert.strictEqual(res.status, 'complete')
      // 3 inbox out of 4 total = 75%
      assert.strictEqual(res.totalInbox, 3)
      assert.strictEqual(res.totalChecked, 4)
      assert.strictEqual(res.overallPercentage, 75)
      assert.strictEqual(res.displayString, '75% (3/4 seeds)')

      // Provider breakdown:
      // Gmail: 2/2 = 100%
      assert.ok(res.byProvider['Gmail'])
      assert.strictEqual(res.byProvider['Gmail'].inboxPercentage, 100)
      assert.strictEqual(res.byProvider['Gmail'].displayString, '100% (2/2 seeds)')

      // Outlook: 1/2 = 50%
      assert.ok(res.byProvider['Outlook'])
      assert.strictEqual(res.byProvider['Outlook'].inboxPercentage, 50)
      assert.strictEqual(res.byProvider['Outlook'].displayString, '50% (1/2 seeds)')
    })

    it('de-duplicates multiple scans for the same seed account', () => {
      const results: SeedPlacementResult[] = [
        {
          campaign_id: 'c1',
          seed_account_id: 'g1',
          provider: 'Gmail',
          landed_in: 'inbox',
          checked_at: '2026-09-19T01:00:00Z',
        },
        {
          campaign_id: 'c1',
          seed_account_id: 'g1',
          provider: 'Gmail',
          landed_in: 'spam',
          checked_at: '2026-09-19T00:30:00Z',
        },
      ]

      const res = calculatePlacementMetrics(results, true)
      // Only 1 unique seed
      assert.strictEqual(res.totalChecked, 1)
      assert.strictEqual(res.totalInbox, 1)
      assert.strictEqual(res.overallPercentage, 100)
    })
  })
})
