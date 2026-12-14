'use client'

import { useCallback, useRef, useState } from 'react'
import {
  parseContactsFile,
  applyDomainAudit,
  type ParseResult,
  type WorkbookParseResult,
  type SheetMeta,
  type AuditProgress,
  type ContactRecord,
} from '@/lib/csv-importer'

export interface AllocatedLead {
  email: string
  dotId: string
  dotName: string
  missionTitle: string
}

export const isCleanLead = (c: ContactRecord) => c.status === 'valid' || c.status === 'deliverable'
export const leadKey = (email: string) => email.toLowerCase().trim()

// Same audit as the campaign wizard: MX, typo-domain and suppression only.
// The per-address Reacher check runs at send time (send-time-verify.ts);
// running it here probed every row at under 2/s and spun up a headless
// Chromium per Outlook/Yahoo address, stalling a 1k list at 0% for minutes.
const AUDIT_BATCH_SIZE = 250
export const ALLOCATED_CHECK_CHUNK_SIZE = 25000

/**
 * Checks which emails are already allocated across Dots in chunks of up to
 * ALLOCATED_CHECK_CHUNK_SIZE to prevent exceeding API payload and DB query limits.
 */
export async function checkAllocatedEmails(
  emails: string[],
  chunkSize: number = ALLOCATED_CHECK_CHUNK_SIZE,
  fetcher: typeof fetch = fetch,
  isCancelled?: () => boolean
): Promise<Map<string, AllocatedLead>> {
  const taken = new Map<string, AllocatedLead>()
  if (!emails || emails.length === 0) {
    return taken
  }

  for (let i = 0; i < emails.length; i += chunkSize) {
    if (isCancelled?.()) break
    const chunk = emails.slice(i, i + chunkSize)
    const res = await fetcher('/api/fleet/missions/allocated', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ emails: chunk }),
    })
    const json = await res.json().catch(() => null)
    if (!res.ok || !json?.ok) throw new Error(json?.error || `HTTP ${res.status}`)
    const allocated: AllocatedLead[] = Array.isArray(json?.allocated) ? json.allocated : []
    for (const a of allocated) {
      if (a && typeof a.email === 'string') {
        taken.set(leadKey(a.email), a)
      }
    }
  }

  return taken
}

/**
 * Parse -> domain audit -> "which rows does another Dot already have" for an
 * uploaded lead list. Shared by the per-Dot Mission drawer and the master-list
 * distributor. `onReady` gets the number of clean, unassigned leads.
 */
export function useLeadListAudit(onReady?: (assignableCount: number) => void) {
  const [file, setFile] = useState<File | null>(null)
  const [selectedSheet, setSelectedSheet] = useState('')
  const [availableSheets, setAvailableSheets] = useState<SheetMeta[]>([])
  const [isProcessing, setIsProcessing] = useState(false)
  const [isAuditing, setIsAuditing] = useState(false)
  const [auditProgress, setAuditProgress] = useState<AuditProgress | null>(null)
  const [auditError, setAuditError] = useState<string | null>(null)
  const [parseResult, setParseResult] = useState<WorkbookParseResult | null>(null)
  const [allocatedElsewhere, setAllocatedElsewhere] = useState<Map<string, AllocatedLead>>(new Map())
  const [isCheckingAllocation, setIsCheckingAllocation] = useState(false)
  const [allocationError, setAllocationError] = useState<string | null>(null)
  // Bumped per run so a superseded one (sheet switch, reset) can't write results.
  const runRef = useRef(0)
  const onReadyRef = useRef(onReady)
  onReadyRef.current = onReady

  const reset = useCallback(() => {
    runRef.current++
    setFile(null)
    setSelectedSheet('')
    setAvailableSheets([])
    setParseResult(null)
    setAuditError(null)
    setAuditProgress(null)
    setIsProcessing(false)
    setIsAuditing(false)
    setAllocatedElsewhere(new Map())
    setIsCheckingAllocation(false)
    setAllocationError(null)
  }, [])

  const process = useCallback((nextFile: File, sheetName?: string) => {
    const runId = ++runRef.current
    const isCurrent = () => runId === runRef.current
    setFile(nextFile)
    setIsProcessing(true)
    setAuditError(null)
    setAuditProgress(null)
    setAllocatedElsewhere(new Map())
    setAllocationError(null)

    parseContactsFile(nextFile, sheetName ? { sheetName, fileName: nextFile.name } : { fileName: nextFile.name })
      .then(async (localResult) => {
        if (!isCurrent()) return
        let finalResult: ParseResult = localResult
        setParseResult(localResult)
        if (localResult.sheets && localResult.sheets.length > 0) {
          setAvailableSheets(localResult.sheets)
          setSelectedSheet(localResult.activeSheet || localResult.sheets[0].name)
        } else if (localResult.sheetNames && localResult.sheetNames.length > 0) {
          setAvailableSheets(localResult.sheetNames.map((name) => ({ name, rowCount: localResult.total })))
          setSelectedSheet(localResult.activeSheet || localResult.sheetNames[0])
        }
        setIsProcessing(false)
        if (localResult.valid === 0) {
          onReadyRef.current?.(0)
          return
        }

        setIsAuditing(true)
        try {
          const audited = await applyDomainAudit(
            localResult,
            'gateways.global',
            (prog) => {
              if (isCurrent()) setAuditProgress(prog)
            },
            AUDIT_BATCH_SIZE,
            { verifyMailboxes: false }
          )
          if (!isCurrent()) return
          finalResult = audited
          setParseResult({
            ...audited,
            sheetNames: localResult.sheetNames,
            sheets: localResult.sheets,
            activeSheet: localResult.activeSheet,
          })
        } catch (err) {
          if (!isCurrent()) return
          setAuditError(err instanceof Error ? err.message : 'Domain audit request failed')
        } finally {
          if (isCurrent()) setIsAuditing(false)
        }
        if (!isCurrent()) return

        // Skip rows another Dot already has, so the next allocation starts
        // after them (Dot 1 took 1-500 -> the next one starts at 501).
        const cleanEmails = finalResult.contacts.filter(isCleanLead).map((c) => c.email)
        let taken = new Map<string, AllocatedLead>()
        setIsCheckingAllocation(true)
        try {
          taken = await checkAllocatedEmails(
            cleanEmails,
            ALLOCATED_CHECK_CHUNK_SIZE,
            fetch,
            () => !isCurrent()
          )
          if (isCurrent()) setAllocatedElsewhere(taken)
        } catch (err) {
          if (isCurrent()) setAllocationError(err instanceof Error ? err.message : String(err))
        } finally {
          if (isCurrent()) setIsCheckingAllocation(false)
        }
        if (!isCurrent()) return
        onReadyRef.current?.(cleanEmails.filter((e) => !taken.has(leadKey(e))).length)
      })
      .catch((err) => {
        if (!isCurrent()) return
        setAuditError(err instanceof Error ? err.message : 'Failed to parse lead file')
        setIsProcessing(false)
      })
  }, [])

  const changeSheet = useCallback(
    (sheetName: string) => {
      if (!file || sheetName === selectedSheet) return
      setSelectedSheet(sheetName)
      process(file, sheetName)
    },
    [file, selectedSheet, process]
  )

  // Clean leads in file order, and the subset no other Dot has yet.
  const cleanContacts = parseResult ? parseResult.contacts.filter(isCleanLead) : []
  const assignableContacts = cleanContacts.filter((c) => !allocatedElsewhere.has(leadKey(c.email)))
  const allocatedByDot = new Map<string, number>()
  for (const c of cleanContacts) {
    const holder = allocatedElsewhere.get(leadKey(c.email))
    if (holder) allocatedByDot.set(holder.dotName, (allocatedByDot.get(holder.dotName) ?? 0) + 1)
  }

  return {
    file,
    selectedSheet,
    availableSheets,
    isProcessing,
    isAuditing,
    isCheckingAllocation,
    busy: isProcessing || isAuditing || isCheckingAllocation,
    auditProgress,
    auditError,
    allocationError,
    parseResult,
    cleanContacts,
    assignableContacts,
    allocatedInFile: cleanContacts.length - assignableContacts.length,
    allocatedByDot,
    process,
    changeSheet,
    reset,
  }
}
