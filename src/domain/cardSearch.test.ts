import { describe, expect, it } from 'vitest'
import { searchCards } from './cardSearch'
import type { Card } from './models'
import { getNextDueAt } from './scheduling'

const cards: readonly Card[] = Object.freeze([
  Object.freeze({ id: 'question-match', deckId: 'network', question: 'TCP handshake', answer: 'Three steps', box: 2, dueAt: 1_000 }),
  Object.freeze({ id: 'answer-match', deckId: 'web', question: 'Which protocol?', answer: 'Uses tcp', box: 1, dueAt: 2_000 }),
  Object.freeze({ id: 'other', deckId: 'network', question: 'UDP', answer: 'Datagram', box: 3, dueAt: 900 }),
])

describe('searching all cards', () => {
  it('matches question text across English letter case', () => {
    expect(searchCards(cards, 'tcp HANDSHAKE', 'all', 1_000).map(({ id }) => id)).toEqual(['question-match'])
  })

  it('matches answer text and trims the query', () => {
    expect(searchCards(cards, '  USES TcP \n', 'all', 1_000).map(({ id }) => id)).toEqual(['answer-match'])
  })

  it('combines text with all three due filters across decks', () => {
    expect(searchCards(cards, ' TcP ', 'all', 1_000).map(({ id }) => id)).toEqual(['question-match', 'answer-match'])
    expect(searchCards(cards, ' TcP ', 'due', 1_000).map(({ id }) => id)).toEqual(['question-match'])
    expect(searchCards(cards, ' TcP ', 'not-due', 1_000).map(({ id }) => id)).toEqual(['answer-match'])
    expect(searchCards(cards, 'no match', 'all', 1_000)).toEqual([])
  })

  it('moves a match from future to due exactly at its deadline', () => {
    expect(searchCards(cards, 'handshake', 'due', 999)).toEqual([])
    expect(searchCards(cards, 'handshake', 'not-due', 999)).toEqual([cards[0]])
    expect(searchCards(cards, 'handshake', 'due', 1_000)).toEqual([cards[0]])
    expect(searchCards(cards, 'handshake', 'not-due', 1_000)).toEqual([])
  })

  it('restores the original order after clearing controls without modifying cards', () => {
    const original = JSON.stringify(cards)
    expect(searchCards(cards, 'tcp', 'not-due', 1_000)).toEqual([cards[1]])
    expect(searchCards(cards, ' \t ', 'all', 1_000)).toEqual(cards)
    expect(JSON.stringify(cards)).toBe(original)
  })

  it('finds the next future deadline across decks for the page refresh', () => {
    expect(getNextDueAt(cards, undefined, 999)).toBe(1_000)
    expect(getNextDueAt(cards, undefined, 1_000)).toBe(2_000)
    expect(getNextDueAt(cards, undefined, 2_000)).toBeUndefined()
  })
})
