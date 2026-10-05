export interface DotLearningProfile {
  dotId: string
  learningLevel: number // 1 to 5
  insightsCount: number
  totalRepliesAnalyzed: number
  positiveRepliesCount: number
  objectionsCount: number
  topPositiveHooks: string[]
  objectionAvoidancePatterns: string[]
  summaryText: string
}

export interface ReplyFeedbackItem {
  sentiment: 'positive' | 'objection' | 'neutral' | 'unsubscribe' | string
  intent?: string
  subject?: string
  bodySnippet?: string
  hookUsed?: string
}

/**
 * Initializes a clean baseline learning profile for a Dot persona.
 */
export function createDefaultLearningProfile(dotId: string): DotLearningProfile {
  return {
    dotId,
    learningLevel: 1,
    insightsCount: 0,
    totalRepliesAnalyzed: 0,
    positiveRepliesCount: 0,
    objectionsCount: 0,
    topPositiveHooks: [
      'Tailored cold infrastructure performance',
      'Dedicated IP warming and inbox placement',
    ],
    objectionAvoidancePatterns: [],
    summaryText: 'Baseline persona profile awaiting outreach telemetry.',
  }
}

/**
 * Ingests reply sentiment and intent feedback to adaptively tune the Dot's profile.
 */
export function recordReplyFeedback(
  current: DotLearningProfile,
  feedback: ReplyFeedbackItem
): DotLearningProfile {
  const updated: DotLearningProfile = {
    ...current,
    totalRepliesAnalyzed: current.totalRepliesAnalyzed + 1,
    topPositiveHooks: [...current.topPositiveHooks],
    objectionAvoidancePatterns: [...current.objectionAvoidancePatterns],
  }

  if (feedback.sentiment === 'positive') {
    updated.positiveRepliesCount = (current.positiveRepliesCount || 0) + 1
    if (feedback.hookUsed && !updated.topPositiveHooks.includes(feedback.hookUsed)) {
      updated.topPositiveHooks.unshift(feedback.hookUsed)
      if (updated.topPositiveHooks.length > 5) {
        updated.topPositiveHooks = updated.topPositiveHooks.slice(0, 5)
      }
    }
  } else if (feedback.sentiment === 'objection') {
    updated.objectionsCount = (current.objectionsCount || 0) + 1
    const pattern = feedback.bodySnippet
      ? `Address concern regarding "${feedback.bodySnippet.slice(0, 60).trim()}..." with ROI validation`
      : 'Address pricing and integration timing concerns with flexible onboarding'

    if (!updated.objectionAvoidancePatterns.includes(pattern)) {
      updated.objectionAvoidancePatterns.unshift(pattern)
      if (updated.objectionAvoidancePatterns.length > 5) {
        updated.objectionAvoidancePatterns = updated.objectionAvoidancePatterns.slice(0, 5)
      }
    }
  }

  // Recalculate insights and learning level
  updated.insightsCount = updated.topPositiveHooks.length + updated.objectionAvoidancePatterns.length
  if (updated.totalRepliesAnalyzed >= 20 || updated.positiveRepliesCount >= 5) {
    updated.learningLevel = 3
  } else if (updated.totalRepliesAnalyzed >= 5 || updated.positiveRepliesCount >= 2) {
    updated.learningLevel = 2
  } else {
    updated.learningLevel = 1
  }

  updated.summaryText = `Level ${updated.learningLevel} Autonomous Agent (${updated.insightsCount} performance insights learned from ${updated.totalRepliesAnalyzed} replies)`
  return updated
}

/**
 * Formats a Dot's accumulated learning profile into clear system guidelines
 * for AI dynamic infill pitch generation.
 */
export function formatLearningsPromptContext(profile: DotLearningProfile): string {
  const positiveSection = profile.topPositiveHooks.length > 0
    ? `\n- HIGH-CONVERTING HOOKS (Use similar angles):\n  ${profile.topPositiveHooks.map((h) => `• ${h}`).join('\n  ')}`
    : ''

  const objectionSection = profile.objectionAvoidancePatterns.length > 0
    ? `\n- OBJECTION MITIGATIONS (Pre-empt past pushback):\n  ${profile.objectionAvoidancePatterns.map((o) => `• ${o}`).join('\n  ')}`
    : ''

  return `[Dot Autonomous Learning - Level ${profile.learningLevel}]:
Apply historical intelligence from past interactions:${positiveSection}${objectionSection}
Keep tone natural, authoritative, and direct.`
}
