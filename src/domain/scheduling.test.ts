import { describe, expect, it } from 'vitest'
import type { Box, Card, Settings } from './models'
import { getDueCards, getNextDueAt, gradeCard, isDue } from './scheduling'

const answeredAt = 1_000_000
const originalCard: Card = {
  id: 'card',
  deckId: 'network',
  question: 'TCP?',
  answer: 'Transport protocol',
  box: 1,
  dueAt: 500,
}

const transitions: {
  from: Box
  correct: boolean
  to: Box
  days: number
  minutes: number
}[] = [
  { from: 1, correct: true, to: 2, days: 172_800_000, minutes: 120_000 },
  { from: 1, correct: false, to: 1, days: 86_400_000, minutes: 60_000 },
  { from: 2, correct: true, to: 3, days: 345_600_000, minutes: 240_000 },
  { from: 2, correct: false, to: 1, days: 86_400_000, minutes: 60_000 },
  { from: 3, correct: true, to: 4, days: 691_200_000, minutes: 480_000 },
  { from: 3, correct: false, to: 1, days: 86_400_000, minutes: 60_000 },
  { from: 4, correct: true, to: 5, days: 1_382_400_000, minutes: 960_000 },
  { from: 4, correct: false, to: 1, days: 86_400_000, minutes: 60_000 },
  { from: 5, correct: true, to: 5, days: 1_382_400_000, minutes: 960_000 },
  { from: 5, correct: false, to: 1, days: 86_400_000, minutes: 60_000 },
]
const units: Settings['intervalUnit'][] = ['days', 'minutes']

describe.each(units)('grading in %s', (unit) => {
  it.each(transitions)('box $from with correct=$correct goes to box $to', (row) => {
    const card = Object.freeze({ ...originalCard, box: row.from })

    expect(gradeCard(card, row.correct, unit, answeredAt)).toEqual({
      ...originalCard,
      box: row.to,
      dueAt: answeredAt + row[unit],
    })
    expect(card.dueAt).toBe(500)
  })
})

describe('isDue', () => {
  it.each([
    { dueAt: 999, ready: true },
    { dueAt: 1_000, ready: true },
    { dueAt: 1_001, ready: false },
  ])('returns $ready for dueAt=$dueAt and now=1000', ({ dueAt, ready }) => {
    expect(isDue({ dueAt }, 1_000)).toBe(ready)
  })
})

describe('deck review selection', () => {
  const cards = Object.freeze([
    { ...originalCard, id: 'later-future', dueAt: 1_100 },
    { ...originalCard, id: 'tie-b', dueAt: 1_000 },
    { ...originalCard, id: 'other-due', deckId: 'web', dueAt: 700 },
    { ...originalCard, id: 'oldest', dueAt: 800 },
    { ...originalCard, id: 'tie-a', dueAt: 1_000 },
    { ...originalCard, id: 'nearest-future', dueAt: 1_010 },
    { ...originalCard, id: 'other-future', deckId: 'web', dueAt: 1_001 },
  ])

  it('sorts due cards by oldest deadline and breaks ties by ID', () => {
    const expected = ['oldest', 'tie-a', 'tie-b']
    expect(getDueCards(cards, 'network', 1_000).map((card) => card.id)).toEqual(expected)
    expect(getDueCards(cards.toReversed(), 'network', 1_000).map((card) => card.id)).toEqual(expected)
  })

  it('returns the nearest strictly future deadline for the selected deck', () => {
    expect(getNextDueAt(cards, 'network', 1_000)).toBe(1_010)
    expect(getNextDueAt(cards, 'web', 1_000)).toBe(1_001)
  })

  it('has no next deadline for an empty deck or when every card is due', () => {
    expect(getDueCards(cards, 'empty', 1_000)).toEqual([])
    expect(getNextDueAt(cards, 'empty', 1_000)).toBeUndefined()
    expect(getNextDueAt(cards, 'network', 1_100)).toBeUndefined()
  })
})
