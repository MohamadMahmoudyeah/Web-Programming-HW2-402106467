import type { Library } from '../domain/library'
import type { Box, Card, Deck, Settings, StudySession } from '../domain/models'
import type { ActiveStudySession } from '../domain/study'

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function asList(value: unknown): unknown[] | undefined {
  return Array.isArray(value) ? value : undefined
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isBox(value: unknown): value is Box {
  return value === 1 || value === 2 || value === 3 || value === 4 || value === 5
}

function isNonnegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function isTimestamp(value: unknown): value is number {
  return isNonnegativeInteger(value) && value <= 8.64e15
}

function readDeck(value: unknown): Deck | undefined {
  if (!isRecord(value) || !isText(value.id) || !isText(value.name)) return

  return { id: value.id, name: value.name.trim() }
}

function readCard(value: unknown): Card | undefined {
  if (!isRecord(value)) return

  const { id, deckId, question, answer, box, dueAt } = value
  if (!isText(id) || !isText(deckId) || !isText(question) || !isText(answer) || !isBox(box)) return
  if (!isTimestamp(dueAt)) return

  return { id, deckId, question: question.trim(), answer: answer.trim(), box, dueAt }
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
  if (!isNonnegativeInteger(currentIndex) || currentIndex !== correctCount + wrongCount) return
  if (currentIndex >= cardIds.length || !isNonnegativeInteger(changedBoxCount) || changedBoxCount > currentIndex) return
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
  const snapshot = emptySnapshot()
  if (!isRecord(value) || value.schemaVersion !== schemaVersion) {
    return { snapshot, issue: 'unknown-version' }
  }

  const rawDecks = asList(value.decks)
  const rawCards = asList(value.cards)
  const settings = readSettings(value.settings)
  const deckIds = new Set<string>()
  const deckNames = new Set<string>()
  const cardIds = new Set<string>()

  for (const entry of rawDecks ?? []) {
    const deck = readDeck(entry)
    if (!deck) continue

    const name = deck.name.toLowerCase()
    if (deckIds.has(deck.id) || deckNames.has(name)) continue

    deckIds.add(deck.id)
    deckNames.add(name)
    snapshot.decks.push(deck)
  }

  for (const entry of rawCards ?? []) {
    const card = readCard(entry)
    if (!card || cardIds.has(card.id) || !deckIds.has(card.deckId)) continue

    cardIds.add(card.id)
    snapshot.cards.push(card)
  }

  if (settings) snapshot.settings = settings
  const activeSession = readStudySession(value.activeSession, deckIds, snapshot.cards)
  if (activeSession) snapshot.activeSession = activeSession

  const partial = rawDecks?.length !== snapshot.decks.length
    || rawCards?.length !== snapshot.cards.length
    || !settings
    || (value.activeSession !== undefined && !activeSession)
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
