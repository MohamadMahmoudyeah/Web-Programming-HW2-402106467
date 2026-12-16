import type { Library } from '../domain/library'
import type { Card, Settings, StudySession } from '../domain/models'
import type { ActiveStudySession } from '../domain/study'
import { asList, isNonnegativeInteger, isRecord, isText, isTimestamp, readLibrary } from './libraryValidation'

export const snapshotKey = 'leitner:v1'
const schemaVersion = 1

export type Snapshot = Library & {
  schemaVersion: typeof schemaVersion
  settings: Settings
  activeSession?: ActiveStudySession
}

export type LoadIssue = 'invalid-json' | 'unknown-version' | 'partial' | 'unavailable'
type LoadResult = { snapshot: Snapshot; issue?: LoadIssue }
type StorageAccess = () => Pick<Storage, 'getItem' | 'setItem'>

const browserStorage: StorageAccess = () => window.localStorage

function emptySnapshot(): Snapshot {
  return { schemaVersion, decks: [], cards: [], settings: { intervalUnit: 'days' } }
}

function readSettings(value: unknown): Settings | undefined {
  if (!isRecord(value)) return

  const { intervalUnit } = value
  if (intervalUnit === 'days' || intervalUnit === 'minutes') return { intervalUnit }
}

function readStudySession(
  value: unknown,
  deckIds: ReadonlySet<string>,
  cards: readonly Card[],
): ActiveStudySession | undefined {
  if (!isRecord(value)) return

  const { deckId, currentIndex, correctCount, wrongCount, changedBoxCount, startedAt, phase } = value
  const cardIds = asList(value.cardIds)
  if (!isText(deckId) || !deckIds.has(deckId) || !cardIds?.every(isText)) return
  if (!isNonnegativeInteger(correctCount) || !isNonnegativeInteger(wrongCount)) return
  const answeredCount = correctCount + wrongCount
  if (!isNonnegativeInteger(currentIndex) || !isNonnegativeInteger(answeredCount) || currentIndex > answeredCount) return
  if (currentIndex >= cardIds.length || !isNonnegativeInteger(changedBoxCount) || changedBoxCount > answeredCount) return
  if (!isTimestamp(startedAt) || (phase !== 'question' && phase !== 'answer')) return
  if (new Set(cardIds).size !== cardIds.length) return

  const deckByCardId = new Map(cards.map((card) => [card.id, card.deckId]))
  for (const [index, id] of cardIds.entries()) {
    const owner = deckByCardId.get(id)
    // Answered cards can have been deleted, but every pending card must still exist.
    if (owner === undefined ? index >= currentIndex : owner !== deckId) return
  }

  const session: StudySession = { deckId, cardIds, currentIndex, correctCount, wrongCount, changedBoxCount, startedAt, phase }
  const { mode, timeoutCount } = value
  if (mode === 'timed' && isNonnegativeInteger(timeoutCount) && timeoutCount <= wrongCount) {
    return { ...session, mode, timeoutCount }
  }
  if (timeoutCount !== undefined) return
  if (mode === 'normal') return { ...session, mode }
  if (mode === undefined) return session
}

function recoverSnapshot(value: unknown): LoadResult {
  if (!isRecord(value) || value.schemaVersion !== schemaVersion) {
    return { snapshot: emptySnapshot(), issue: 'unknown-version' }
  }

  const { library, deckIds, issue } = readLibrary(value, 'recover')
  const settings = readSettings(value.settings)
  const snapshot: Snapshot = { ...emptySnapshot(), ...library }
  if (settings) snapshot.settings = settings
  const activeSession = readStudySession(value.activeSession, deckIds, library.cards)
  if (activeSession) snapshot.activeSession = activeSession

  const partial = issue || !settings || (value.activeSession !== undefined && !activeSession)
  return partial ? { snapshot, issue: 'partial' } : { snapshot }
}

export function loadSnapshot(getStorage = browserStorage): LoadResult {
  let raw: string | null
  try {
    raw = getStorage().getItem(snapshotKey)
  } catch {
    return { snapshot: emptySnapshot(), issue: 'unavailable' }
  }

  if (raw === null) return { snapshot: emptySnapshot() }

  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return { snapshot: emptySnapshot(), issue: 'invalid-json' }
  }
  return recoverSnapshot(value)
}

export function saveSnapshot(snapshot: Snapshot, getStorage = browserStorage): boolean {
  try {
    getStorage().setItem(snapshotKey, JSON.stringify(snapshot))
    return true
  } catch {
    return false
  }
}
