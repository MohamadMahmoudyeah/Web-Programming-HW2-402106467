import type { Card, Deck } from './models'
import { isDue } from './scheduling'
import { deleteClozeCard } from './cloze'
import type { ClozeSource } from './cloze'

export type LibraryCard = Card & { clozeSourceId?: string }

export type Library = {
  decks: Deck[]
  cards: LibraryCard[]
  clozeSources?: ClozeSource[]
}

export type CardFields = Pick<Card, 'question' | 'answer'>

export type LibraryResult = { library: Library; error?: never } | { error: string; library?: never }

const missingDeck = 'مجموعه پیدا نشد.'

function deckNameError(decks: Deck[], name: string, editingId?: string) {
  if (!name) return 'نام مجموعه را وارد کنید.'
  if (decks.some((deck) => deck.id !== editingId && deck.name.toLowerCase() === name.toLowerCase())) {
    return 'مجموعه‌ای با این نام وجود دارد.'
  }
}

export function createDeck(library: Library, id: string, input: string): LibraryResult {
  const name = input.trim()
  const error = deckNameError(library.decks, name)
  if (error) return { error }
  if (library.decks.some((deck) => deck.id === id)) return { error: 'شناسهٔ مجموعه تکراری است.' }

  return { library: { ...library, decks: [...library.decks, { id, name }] } }
}

export function renameDeck(library: Library, id: string, input: string): LibraryResult {
  if (!library.decks.some((deck) => deck.id === id)) return { error: missingDeck }

  const name = input.trim()
  const error = deckNameError(library.decks, name, id)
  if (error) return { error }

  const decks = library.decks.map((deck) => deck.id === id ? { ...deck, name } : deck)
  return { library: { ...library, decks } }
}

export function deleteDeck(library: Library, id: string): Library {
  return {
    decks: library.decks.filter((deck) => deck.id !== id),
    cards: library.cards.filter((card) => card.deckId !== id),
    ...(library.clozeSources && { clozeSources: library.clozeSources.filter((source) => source.deckId !== id) }),
  }
}

function normalizeCardFields(fields: CardFields) {
  return { question: fields.question.trim(), answer: fields.answer.trim() }
}

function cardFieldsError({ question, answer }: CardFields) {
  if (!question) return 'سؤال کارت را وارد کنید.'
  if (!answer) return 'پاسخ کارت را وارد کنید.'
}

export function createCard(
  library: Library,
  input: CardFields & Pick<Card, 'id' | 'deckId'>,
  now: number,
): LibraryResult {
  if (!library.decks.some((deck) => deck.id === input.deckId)) return { error: missingDeck }
  if (library.cards.some((card) => card.id === input.id)) return { error: 'شناسهٔ کارت تکراری است.' }

  const fields = normalizeCardFields(input)
  const error = cardFieldsError(fields)
  if (error) return { error }

  const card: Card = { id: input.id, deckId: input.deckId, ...fields, box: 1, dueAt: now }
  return { library: { ...library, cards: [...library.cards, card] } }
}

export function editCard(library: Library, id: string, input: CardFields): LibraryResult {
  const card = library.cards.find((entry) => entry.id === id)
  if (!card) return { error: 'کارت پیدا نشد.' }
  if (card.clozeSourceId) return { error: 'برای ویرایش کارت Cloze، منبع آن را ویرایش کنید.' }

  const fields = normalizeCardFields(input)
  const error = cardFieldsError(fields)
  if (error) return { error }

  const cards = library.cards.map((card) => card.id === id ? { ...card, ...fields } : card)
  return { library: { ...library, cards } }
}

export function deleteCard(library: Library, id: string): Library {
  const sourceId = library.cards.find((card) => card.id === id)?.clozeSourceId
  if (sourceId) return deleteClozeCard(library, sourceId, id)

  return { ...library, cards: library.cards.filter((card) => card.id !== id) }
}

export function countDeckCards(cards: Card[], deckId: string, now: number) {
  let total = 0
  let due = 0

  for (const card of cards) {
    if (card.deckId === deckId) {
      total += 1
      if (isDue(card, now)) due += 1
    }
  }

  return { total, due }
}
