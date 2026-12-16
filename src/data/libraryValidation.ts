import { clozeCardFields, parseCloze } from '../domain/cloze'
import type { ClozeSource } from '../domain/cloze'
import type { Library, LibraryCard } from '../domain/library'
import type { Box, Deck } from '../domain/models'

export type LibraryIssue =
  | 'shape'
  | 'deck'
  | 'card'
  | 'duplicate-deck-id'
  | 'duplicate-deck-name'
  | 'duplicate-card-id'
  | 'orphan-card'
  | 'cloze'

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function asList(value: unknown): unknown[] | undefined {
  return Array.isArray(value) ? value : undefined
}

export function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

export function isNonnegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

export function isTimestamp(value: unknown): value is number {
  return isNonnegativeInteger(value) && value <= 8.64e15
}

function isBox(value: unknown): value is Box {
  return value === 1 || value === 2 || value === 3 || value === 4 || value === 5
}

export function hasOnlyFields(value: Record<string, unknown>, fields: readonly string[]): boolean {
  return Object.keys(value).every((key) => fields.includes(key))
}

function readDeck(value: unknown, strict: boolean): Deck | undefined {
  if (!isRecord(value) || !isText(value.id) || !isText(value.name)) return
  if (strict && !hasOnlyFields(value, ['id', 'name'])) return

  return { id: value.id, name: value.name.trim() }
}

function readCard(value: unknown, strict: boolean): LibraryCard | undefined {
  if (!isRecord(value)) return
  if (strict && !hasOnlyFields(value, ['id', 'deckId', 'question', 'answer', 'box', 'dueAt', 'clozeSourceId'])) return

  const { id, deckId, question, answer, box, dueAt, clozeSourceId } = value
  if (!isText(id) || !isText(deckId) || !isText(question) || !isText(answer) || !isBox(box) || !isTimestamp(dueAt)) return

  if (clozeSourceId !== undefined && !isText(clozeSourceId)) return

  return {
    id, deckId, question: question.trim(), answer: answer.trim(), box, dueAt,
    ...(clozeSourceId !== undefined && { clozeSourceId }),
  }
}

function readClozeSource(value: unknown, deckIds: ReadonlySet<string>, cards: ReadonlyMap<string, LibraryCard>, strict: boolean): ClozeSource | undefined {
  if (!isRecord(value) || (strict && !hasOnlyFields(value, ['id', 'deckId', 'text', 'cardIds']))) return

  const { id, deckId, text } = value
  const cardIds = asList(value.cardIds)
  if (!isText(id) || !isText(deckId) || !deckIds.has(deckId) || !isText(text) || !cardIds?.every(isText)) return

  const { parsed } = parseCloze(text)
  if (!parsed || parsed.blanks.length !== cardIds.length || new Set(cardIds).size !== cardIds.length) return

  for (const [index, cardId] of cardIds.entries()) {
    const card = cards.get(cardId)
    if (card?.clozeSourceId !== id || card.deckId !== deckId) return

    const fields = clozeCardFields(parsed, index)
    if (fields.question !== card.question || fields.answer !== card.answer) return
  }

  return { id, deckId, text, cardIds }
}

function readClozeSources(value: unknown, library: Library, deckIds: ReadonlySet<string>, strict: boolean) {
  const raw = asList(value)
  const cards = new Map(library.cards.map((card) => [card.id, card]))
  const sources = new Map<string, ClozeSource>()
  const linkedCards = new Set<string>()
  let invalid = value !== undefined && !raw

  for (const entry of raw ?? []) {
    const source = readClozeSource(entry, deckIds, cards, strict)
    if (!source || sources.has(source.id)) {
      invalid = true
      continue
    }
    sources.set(source.id, source)
    for (const id of source.cardIds) linkedCards.add(id)
  }

  const healthyCards = library.cards.filter((card) => !card.clozeSourceId || linkedCards.has(card.id))
  if (healthyCards.length !== library.cards.length) invalid = true

  return {
    library: { ...library, cards: healthyCards, ...(raw && { clozeSources: [...sources.values()] }) },
    invalid,
  }
}

export function readLibrary(value: Record<string, unknown>, mode: 'recover' | 'strict') {
  const decks: Deck[] = []
  const cards: LibraryCard[] = []
  const library: Library = { decks, cards }
  const rawDecks = asList(value.decks)
  const rawCards = asList(value.cards)
  const deckIds = new Set<string>()
  const deckNames = new Set<string>()
  const cardIds = new Set<string>()
  const strict = mode === 'strict'
  let issue: LibraryIssue | undefined

  if (!rawDecks || !rawCards) issue = 'shape'

  for (const entry of rawDecks ?? []) {
    const deck = readDeck(entry, strict)
    if (!deck) {
      issue ??= 'deck'
      continue
    }

    const name = deck.name.toLowerCase()
    if (deckIds.has(deck.id)) {
      issue ??= 'duplicate-deck-id'
    } else if (deckNames.has(name)) {
      issue ??= 'duplicate-deck-name'
    } else {
      deckIds.add(deck.id)
      deckNames.add(name)
      decks.push(deck)
    }
  }

  for (const entry of rawCards ?? []) {
    const card = readCard(entry, strict)
    if (!card) {
      issue ??= 'card'
    } else if (cardIds.has(card.id)) {
      issue ??= 'duplicate-card-id'
    } else if (!deckIds.has(card.deckId)) {
      issue ??= 'orphan-card'
    } else {
      cardIds.add(card.id)
      cards.push(card)
    }
  }

  const cloze = readClozeSources(value.clozeSources, library, deckIds, strict)
  if (cloze.invalid) issue ??= 'cloze'
  return { library: cloze.library, deckIds, issue }
}
