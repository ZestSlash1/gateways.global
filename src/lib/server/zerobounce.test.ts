import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createZeroBounceProvider } from './zerobounce'

test('bulk adapter uploads actual CSV lines, reads progress and maps the result file conservatively', async () => {
  const emails = ['rene@example.test','second@example.test','last@example.test']
  let calls = 0
  const provider = createZeroBounceProvider('fixture', async (url, init) => {
    calls++
    const path = new URL(String(url)).pathname
    if (path.endsWith('/sendfile')) {
      const file = (init?.body as FormData).get('file') as File
      assert.equal(await file.text(), 'email\r\n' + emails.join('\r\n'))
      return Response.json({ success: true, file_id: 'file' })
    }
    if (path.endsWith('/filestatus')) return Response.json({ success: true, file_id: 'file',
      file_status: calls === 2 ? 'Processing' : 'Complete', complete_percentage: calls === 2 ? '50%' : '100%' })
    return new Response('email,ZB Status,ZB Sub Status\r\nrene@example.test,valid,\r\nsecond@example.test,invalid,mailbox_quota_exceeded\r\nlast@example.test,unrecognized,')
  })
  await assert.rejects(() => provider.createBulkTask(['bad\r\nline@example.test']))
  const { taskId } = await provider.createBulkTask(emails)
  assert.equal((await provider.getBulkTask(taskId, 3)).checked, 1)
  const task = await provider.getBulkTask(taskId, 3)
  assert.deepEqual(task.results?.map(check => check.verdict), ['deliverable','risky','unknown'])
  assert.equal(calls, 4)
})
