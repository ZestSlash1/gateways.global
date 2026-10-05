import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  createDefaultLearningProfile,
  recordReplyFeedback,
  formatLearningsPromptContext,
  DotLearningProfile,
} from './fleet-learning'

describe('Dot Continuous Learning Engine', () => {
  it('initializes default learning profile for a Dot', () => {
    const profile = createDefaultLearningProfile('dot-jack')
    assert.equal(profile.dotId, 'dot-jack')
    assert.equal(profile.learningLevel, 1)
    assert.equal(profile.insightsCount, 0)
    assert.equal(profile.totalRepliesAnalyzed, 0)
    assert.ok(Array.isArray(profile.topPositiveHooks))
    assert.ok(Array.isArray(profile.objectionAvoidancePatterns))
  })

  it('records positive reply feedback and elevates learning profile', () => {
    let profile = createDefaultLearningProfile('dot-jack')

    profile = recordReplyFeedback(profile, {
      sentiment: 'positive',
      intent: 'meeting_request',
      subject: 'Re: Quick question regarding Stripe',
      bodySnippet: 'Sounds interesting, let us talk Thursday afternoon.',
      hookUsed: 'Noticed your cross-border payments expansion',
    })

    assert.equal(profile.totalRepliesAnalyzed, 1)
    assert.equal(profile.positiveRepliesCount, 1)
    assert.ok(profile.topPositiveHooks.includes('Noticed your cross-border payments expansion'))
    assert.ok(profile.insightsCount > 0)
  })

  it('records objection feedback to form avoidance guidelines', () => {
    let profile = createDefaultLearningProfile('dot-jack')

    profile = recordReplyFeedback(profile, {
      sentiment: 'objection',
      intent: 'pricing_concern',
      subject: 'Re: Quick question',
      bodySnippet: 'Too expensive, we only consider open source tooling.',
    })

    assert.equal(profile.totalRepliesAnalyzed, 1)
    assert.equal(profile.objectionsCount, 1)
    assert.ok(profile.objectionAvoidancePatterns.length > 0)
  })

  it('formats learned insights into actionable LLM prompt instructions', () => {
    const profile: DotLearningProfile = {
      dotId: 'dot-jack',
      learningLevel: 3,
      insightsCount: 7,
      totalRepliesAnalyzed: 25,
      positiveRepliesCount: 8,
      objectionsCount: 3,
      topPositiveHooks: ['Cross-border compliance savings', 'API latency reduction'],
      objectionAvoidancePatterns: ['Do not quote rigid monthly pricing upfront'],
      summaryText: 'Level 3 autonomous agent with proven fintech hooks',
    }

    const promptSnippet = formatLearningsPromptContext(profile)
    assert.match(promptSnippet, /Cross-border compliance savings/)
    assert.match(promptSnippet, /Do not quote rigid monthly pricing upfront/)
    assert.match(promptSnippet, /Level 3/)
  })
})
