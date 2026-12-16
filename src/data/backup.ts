import type { Library } from '../domain/library'
import { hasOnlyFields, isRecord, readLibrary } from './libraryValidation'
import type { LibraryIssue } from './libraryValidation'

const backupVersion = 1

export type BackupIssue = LibraryIssue | 'invalid-json' | 'unknown-version' | 'unreadable'
type BackupResult = { library: Library; issue?: never } | { library?: never; issue: BackupIssue }

export function serializeBackup({ decks, cards, clozeSources }: Library): string {
  return JSON.stringify({ schemaVersion: backupVersion, decks, cards, clozeSources }, null, 2)
}

export function parseBackup(raw: string): BackupResult {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return { issue: 'invalid-json' }
  }

  if (!isRecord(value) || !hasOnlyFields(value, ['schemaVersion', 'decks', 'cards', 'clozeSources'])) return { issue: 'shape' }
  if (value.schemaVersion !== backupVersion) return { issue: 'unknown-version' }

  const { library, issue } = readLibrary(value, 'strict')
  return issue ? { issue } : { library }
}

export async function readBackup(file: Pick<File, 'text'>): Promise<BackupResult> {
  let raw: string
  try {
    raw = await file.text()
  } catch {
    return { issue: 'unreadable' }
  }
  return parseBackup(raw)
}

export function downloadBackup(library: Library): void {
  const blob = new Blob([serializeBackup(library)], { type: 'application/json' })
  const link = document.createElement('a')
  const url = URL.createObjectURL(blob)

  try {
    link.href = url
    link.download = `leitner-backup-${new Date().toISOString().slice(0, 10)}.json`
    document.body.append(link)
    link.click()
  } finally {
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 0)
  }
}
