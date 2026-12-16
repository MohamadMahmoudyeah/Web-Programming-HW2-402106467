import { describe, expect, it } from 'vitest'
import { countDeckCards, createCard, createDeck, deleteCard, deleteDeck, editCard, renameDeck } from './library'
import type { Library } from './library'

const library: Library = {
  decks: [{ id: 'network', name: 'Network' }, { id: 'web', name: 'Web' }],
  cards: [
    { id: 'tcp', deckId: 'network', question: 'TCP?', answer: 'Transport protocol', box: 3, dueAt: 150 },
    { id: 'udp', deckId: 'network', question: 'UDP?', answer: 'Datagram protocol', box: 1, dueAt: 200 },
    { id: 'http', deckId: 'web', question: 'HTTP?', answer: 'Application protocol', box: 1, dueAt: 100 },
  ],
}

const newCard = { id: 'ip', deckId: 'network', question: ' IP? ', answer: ' Internet Protocol ' }

describe('decks', () => {
  it('trims a new deck name and rejects blank names', () => {
    expect(createDeck(library, 'data', '  Data  ').library?.decks).toContainEqual({ id: 'data', name: 'Data' })
    expect(createDeck(library, 'data', ' \t ')).toEqual({ error: 'نام مجموعه را وارد کنید.' })
    expect(renameDeck(library, 'network', '  ')).toEqual({ error: 'نام مجموعه را وارد کنید.' })
  })

  it('rejects a duplicate name on creation and rename regardless of English letter case', () => {
    const duplicate = { error: 'مجموعه‌ای با این نام وجود دارد.' }
    expect(createDeck(library, 'other', '  nEtWoRk  ')).toEqual(duplicate)
    expect(renameDeck(library, 'network', '  wEB  ')).toEqual(duplicate)
  })

  it('allows a deck to keep its own name with a different case', () => {
    const result = renameDeck(library, 'network', '  NETWORK  ')
    expect(result.library?.decks).toEqual([{ id: 'network', name: 'NETWORK' }, library.decks[1]])
    expect(result.library?.cards).toEqual(library.cards)
  })

  it('deletes the deck and its cards while preserving other decks and their cards', () => {
    expect(deleteDeck(library, 'network')).toEqual({
      decks: [library.decks[1]],
      cards: [library.cards[2]],
    })
    expect(library.decks).toHaveLength(2)
    expect(library.cards).toHaveLength(3)
  })
})

describe('cards', () => {
  it('creates a card with the given unique ID, box 1, and a due date equal to creation time', () => {
    const result = createCard(library, newCard, 100)
    expect(result.library?.cards).toEqual([
      ...library.cards,
      { id: 'ip', deckId: 'network', question: 'IP?', answer: 'Internet Protocol', box: 1, dueAt: 100 },
    ])
    expect(createCard(library, { ...newCard, id: 'tcp' }, 100)).toHaveProperty('error')
    expect(library.cards).toHaveLength(3)
  })

  it.each([
    { fields: { question: ' \t', answer: 'valid' }, message: 'سؤال کارت را وارد کنید.' },
    { fields: { question: 'valid', answer: ' \n ' }, message: 'پاسخ کارت را وارد کنید.' },
  ])('rejects whitespace-only fields on creation and edit ($message)', ({ fields, message }) => {
    expect(createCard(library, { ...newCard, ...fields }, 100)).toEqual({ error: message })
    expect(editCard(library, 'tcp', fields)).toEqual({ error: message })
  })

  it('rejects adding a card to a missing deck', () => {
    expect(createCard(library, { ...newCard, deckId: 'missing' }, 100)).toEqual({ error: 'مجموعه پیدا نشد.' })
  })

  it('edits card content while preserving identity and review fields', () => {
    const result = editCard(library, 'tcp', { question: '  TCP setup? ', answer: ' Three-way handshake. ' })
    expect(result.library?.cards[0]).toEqual({
      id: 'tcp', deckId: 'network', question: 'TCP setup?', answer: 'Three-way handshake.', box: 3, dueAt: 150,
    })
    expect(result.library?.cards.slice(1)).toEqual(library.cards.slice(1))
  })

  it('deletes only the selected card', () => {
    expect(deleteCard(library, 'tcp')).toEqual({ decks: library.decks, cards: library.cards.slice(1) })
  })

  it('counts only the selected deck and includes cards due exactly now', () => {
    expect(countDeckCards(library.cards, 'network', 149)).toEqual({ total: 2, due: 0 })
    expect(countDeckCards(library.cards, 'network', 150)).toEqual({ total: 2, due: 1 })
    expect(countDeckCards(library.cards, 'web', 150)).toEqual({ total: 1, due: 1 })
    expect(countDeckCards(library.cards, 'missing', 150)).toEqual({ total: 0, due: 0 })
  })
})
