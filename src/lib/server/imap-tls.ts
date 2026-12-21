import 'server-only'
import { readFileSync } from 'node:fs'

// Scoped to local Mailcow scanners and owner confirmation. Never change process-wide trust.
export function scannerTls(env: NodeJS.ProcessEnv = process.env, read = (path: string) => readFileSync(path, 'utf8')) {
  const path = env.BOUNCE_IMAP_CA_FILE?.trim()
  const servername = env.BOUNCE_IMAP_SERVERNAME?.trim()
  if (path && !servername) throw new Error('BOUNCE_IMAP_SERVERNAME is required with a private IMAP certificate')
  const ca = path ? read(path) : undefined
  if (path && !ca?.includes('-----BEGIN CERTIFICATE-----')) throw new Error('Invalid IMAP certificate file')
  return { servername, tls: { rejectUnauthorized: true, ...(ca ? { ca } : {}) } }
}
