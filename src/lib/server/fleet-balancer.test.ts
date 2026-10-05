import test, { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  categorizeDomain,
  interleaveLeads,
  type EspProvider,
  type BalancedLead,
} from './fleet-balancer'

describe('ESP Smart Balancer', () => {
  describe('categorizeDomain', () => {
    it('correctly identifies Google domains from email and domain string', () => {
      assert.equal(categorizeDomain('alice@gmail.com'), 'google')
      assert.equal(categorizeDomain('bob@googlemail.com'), 'google')
      assert.equal(categorizeDomain('carol@GOOGLE.COM'), 'google')
      assert.equal(categorizeDomain('gmail.com'), 'google')
    })

    it('correctly identifies Microsoft domains', () => {
      assert.equal(categorizeDomain('david@outlook.com'), 'microsoft')
      assert.equal(categorizeDomain('eva@hotmail.com'), 'microsoft')
      assert.equal(categorizeDomain('frank@live.com'), 'microsoft')
      assert.equal(categorizeDomain('grace@msn.com'), 'microsoft')
      assert.equal(categorizeDomain('office365.com'), 'microsoft')
    })

    it('correctly identifies Yahoo / AOL domains', () => {
      assert.equal(categorizeDomain('heidi@yahoo.com'), 'yahoo')
      assert.equal(categorizeDomain('ivan@ymail.com'), 'yahoo')
      assert.equal(categorizeDomain('judy@aol.com'), 'yahoo')
      assert.equal(categorizeDomain('ken@rocketmail.com'), 'yahoo')
    })

    it('classifies custom and business domains as corporate', () => {
      assert.equal(categorizeDomain('larry@stripe.com'), 'corporate')
      assert.equal(categorizeDomain('mary@gateways.global'), 'corporate')
      assert.equal(categorizeDomain('ned@acme.inc'), 'corporate')
      assert.equal(categorizeDomain('acme.org'), 'corporate')
    })

    it('handles malformed or empty input safely as corporate', () => {
      assert.equal(categorizeDomain(''), 'corporate')
      assert.equal(categorizeDomain('not-an-email'), 'corporate')
    })
  })

  describe('interleaveLeads', () => {
    it('interleaves balanced leads round-robin across providers', () => {
      const leads = [
        { id: '1', email: 'g1@gmail.com' },
        { id: '2', email: 'g2@gmail.com' },
        { id: '3', email: 'm1@outlook.com' },
        { id: '4', email: 'm2@outlook.com' },
        { id: '5', email: 'y1@yahoo.com' },
        { id: '6', email: 'y2@yahoo.com' },
        { id: '7', email: 'c1@corporate.com' },
        { id: '8', email: 'c2@corporate.com' },
      ]

      const interleaved = interleaveLeads(leads)
      assert.equal(interleaved.length, 8)

      // First round: 1 from each provider in order
      assert.equal(interleaved[0].espProvider, 'google')
      assert.equal(interleaved[0].queueOrder, 0)
      assert.equal(interleaved[1].espProvider, 'microsoft')
      assert.equal(interleaved[1].queueOrder, 1)
      assert.equal(interleaved[2].espProvider, 'yahoo')
      assert.equal(interleaved[2].queueOrder, 2)
      assert.equal(interleaved[3].espProvider, 'corporate')
      assert.equal(interleaved[3].queueOrder, 3)

      // Second round
      assert.equal(interleaved[4].espProvider, 'google')
      assert.equal(interleaved[4].queueOrder, 4)
      assert.equal(interleaved[5].espProvider, 'microsoft')
      assert.equal(interleaved[5].queueOrder, 5)
      assert.equal(interleaved[6].espProvider, 'yahoo')
      assert.equal(interleaved[6].queueOrder, 6)
      assert.equal(interleaved[7].espProvider, 'corporate')
      assert.equal(interleaved[7].queueOrder, 7)
    })

    it('respects targetQuota cap', () => {
      const leads = [
        { id: '1', email: 'g1@gmail.com' },
        { id: '2', email: 'm1@outlook.com' },
        { id: '3', email: 'y1@yahoo.com' },
        { id: '4', email: 'c1@corp.com' },
        { id: '5', email: 'g2@gmail.com' },
        { id: '6', email: 'm2@outlook.com' },
      ]

      const interleaved = interleaveLeads(leads, 3)
      assert.equal(interleaved.length, 3)
      assert.equal(interleaved[0].email, 'g1@gmail.com')
      assert.equal(interleaved[1].email, 'm1@outlook.com')
      assert.equal(interleaved[2].email, 'y1@yahoo.com')
    })

    it('gracefully handles skewed distributions without skipping remaining leads', () => {
      const leads = [
        { id: '1', email: 'g1@gmail.com' },
        { id: '2', email: 'g2@gmail.com' },
        { id: '3', email: 'g3@gmail.com' },
        { id: '4', email: 'm1@outlook.com' },
      ]

      const interleaved = interleaveLeads(leads)
      assert.equal(interleaved.length, 4)
      assert.equal(interleaved[0].espProvider, 'google')
      assert.equal(interleaved[1].espProvider, 'microsoft')
      assert.equal(interleaved[2].espProvider, 'google')
      assert.equal(interleaved[3].espProvider, 'google')
    })

    it('handles empty lead pool safely', () => {
      const interleaved = interleaveLeads([])
      assert.deepEqual(interleaved, [])
    })
  })
})
