import type { Library } from '../domain/library'
import type { Box, Card, Deck } from '../domain/models'

export type LibraryIssue =
  | 'shape'
  | 'deck'
  | 'card'
  | 'duplicate-deck-id'
  | 'duplicate-deck-name'
  | 'duplicate-card-id'
  | 'orphan-card'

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

function readCard(value: unknown, strict: boolean): Card | undefined {
  if (!isRecord(value)) return
  if (strict && !hasOnlyFields(value, ['id', 'deckId', 'question', 'answer', 'box', 'dueAt'])) return

  const { id, deckId, question, answer, box, dueAt } = value
  if (!isText(id) || !isText(deckId) || !isText(question) || !isText(answer) || !isBox(box) || !isTimestamp(dueAt)) return

  return { id, deckId, question: question.trim(), answer: answer.trim(), box, dueAt }
}

export function readLibrary(value: Record<string, unknown>, mode: 'recover' | 'strict') {
  const decks: Deck[] = []
  const cards: Card[] = []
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

  return { library, deckIds, issue }
}
