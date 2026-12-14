/**
 * First-run checklist, shown on the dashboard while the workspace has no
 * campaigns:
 *   1. Sending mailbox: at least one mailbox that isn't paused
 *   2. DNS: SPF/DKIM/DMARC pass on the sending domains (/api/readiness)
 *   3. Test email sent
 *   4. Create a campaign (unlocked once 1-3 are done)
 * It used to key off "emails sent" (all-time send_stats), which a leftover
 * test row kept above zero.
 */

export interface FirstRunChecklistState {
  totalSent: number
  mailboxCount: number
  dnsVerified: boolean
  testEmailSent: boolean
  isSimulatedPreview?: boolean
}

export interface FirstRunStepItem {
  id: 'connect_mailbox' | 'verify_dns' | 'send_test_email' | 'ramp_auto_start'
  stepNumber: number
  title: string
  description: string
  status: 'completed' | 'in_progress' | 'pending' | 'locked'
  actionLabel?: string
  actionHref?: string
}

/** The checklist shows until the first campaign exists (and only once data has loaded). */
export function shouldShowFirstRunChecklist(campaignCount: number, loaded: boolean = true): boolean {
  return loaded && campaignCount === 0
}

/**
 * Calculates the status of each step in the 4-step onboarding checklist.
 */
export function calculateChecklistSteps(params: {
  mailboxCount: number
  dnsVerified: boolean
  testEmailSent: boolean
}): {
  steps: FirstRunStepItem[]
  allPrerequisitesMet: boolean
  completionCount: number
  progressPercent: number
} {
  const { mailboxCount, dnsVerified, testEmailSent } = params

  const step1Complete = mailboxCount > 0
  const step2Complete = dnsVerified
  const step3Complete = testEmailSent
  const step4Unlocked = step1Complete && step2Complete && step3Complete

  const steps: FirstRunStepItem[] = [
    {
      id: 'connect_mailbox',
      stepNumber: 1,
      title: 'Have a sending mailbox',
      description: 'At least one mailbox that is not paused. New mailboxes start warming at 20 emails/day.',
      status: step1Complete ? 'completed' : 'pending',
      actionLabel: step1Complete ? 'Manage Mailboxes' : 'Connect Mailbox',
      actionHref: '/manage',
    },
    {
      id: 'verify_dns',
      stepNumber: 2,
      title: 'Verify DNS authentication',
      description: 'SPF, DKIM and DMARC must pass on every domain the sending mailboxes use.',
      status: step2Complete ? 'completed' : 'pending',
      actionLabel: step2Complete ? 'View DNS Records' : 'Probe DNS Records',
      actionHref: '/manage#health',
    },
    {
      id: 'send_test_email',
      stepNumber: 3,
      title: 'Send a test email to yourself',
      description:
        'Send one real email from a sending mailbox to your own address, then check where it landed and its SPF/DKIM/DMARC results ("Show original" in Gmail). Uses one send of that mailbox\'s warmup cap.',
      status: step3Complete ? 'completed' : 'pending',
      actionLabel: step3Complete ? 'Resend Test Ping' : 'Send Test Ping',
    },
    {
      id: 'ramp_auto_start',
      stepNumber: 4,
      title: 'Create a campaign',
      description:
        "Campaigns send at most each mailbox's warmup cap per day and keep draining the queue on later days.",
      status: step4Unlocked ? 'completed' : 'locked',
      actionLabel: step4Unlocked ? 'Create Campaign' : 'Awaiting Steps 1–3',
      actionHref: '/campaigns/new',
    },
  ]

  const completionCount = [step1Complete, step2Complete, step3Complete, step4Unlocked].filter(
    Boolean
  ).length

  const progressPercent = Math.round((completionCount / 4) * 100)

  return {
    steps,
    allPrerequisitesMet: step4Unlocked,
    completionCount,
    progressPercent,
  }
}
