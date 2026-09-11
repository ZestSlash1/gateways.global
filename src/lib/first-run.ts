/**
 * First-Run Checklist Core Logic & Helpers
 *
 * Requirements:
 * - Visible when totalSent === 0 (or preview mode forced)
 * - 4 Steps:
 *   1. Connect mailbox: completed if mailboxes.length > 0 (or at least 1 active/connected mailbox)
 *   2. Verify DNS: completed if DNS health check passes (SPF, DKIM, DMARC)
 *   3. Send test email: completed if test email has been sent
 *   4. Ramp starts automatically: read-only automated unlock once 1-3 are done
 * - Permanently hidden once totalSent > 0 (unless developer preview toggle is active)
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

/**
 * Determines whether the First-Run Checklist should be displayed on the Overview page.
 * - Shown when totalSent === 0 or when developer/evaluator preview mode is active.
 * - Permanently hidden when totalSent > 0 unless preview mode is explicitly enabled.
 */
export function shouldShowFirstRunChecklist(
  totalSent: number,
  previewMode: boolean = false
): boolean {
  if (previewMode) return true
  return totalSent === 0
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
      title: 'Connect sender mailbox',
      description:
        'Provision and authenticate at least one Google Workspace, Microsoft 365, or SMTP sender identity.',
      status: step1Complete ? 'completed' : 'pending',
      actionLabel: step1Complete ? 'Manage Mailboxes' : 'Connect Mailbox',
      actionHref: '/manage',
    },
    {
      id: 'verify_dns',
      stepNumber: 2,
      title: 'Verify DNS authentication',
      description:
        'Validate cryptographic SPF records, DKIM 2048-bit selectors, and DMARC enforcement policies.',
      status: step2Complete ? 'completed' : 'pending',
      actionLabel: step2Complete ? 'View DNS Records' : 'Probe DNS Records',
      actionHref: '/manage#health',
    },
    {
      id: 'send_test_email',
      stepNumber: 3,
      title: 'Send a test email to yourself',
      description:
        'Execute an end-to-end synthetic dispatch to verify inbox delivery and DKIM alignment in your primary client.',
      status: step3Complete ? 'completed' : 'pending',
      actionLabel: step3Complete ? 'Resend Test Ping' : 'Send Test Ping',
    },
    {
      id: 'ramp_auto_start',
      stepNumber: 4,
      title: 'Automated volume ramp protocol',
      description:
        'Once steps 1–3 are verified, the automated Day 1 warmup schedule starts instantly with dynamic jitter throttling.',
      status: step4Unlocked ? 'completed' : 'locked',
      actionLabel: step4Unlocked ? 'Ramp Primed & Ready' : 'Awaiting Steps 1–3',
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
