export function queueView<T extends { status: string }>(jobs: T[]) {
  const active = jobs.filter(job => ['running', 'paused', 'submitting'].includes(job.status))
  const current = active.length ? active : jobs.slice(0, 1)
  return { current, history: jobs.filter(job => !current.includes(job)) }
}
