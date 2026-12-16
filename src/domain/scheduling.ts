import type { Box, Card, Settings } from './models'

const nextBox: Record<Box, Box> = { 1: 2, 2: 3, 3: 4, 4: 5, 5: 5 }
const intervalByBox: Record<Box, number> = { 1: 1, 2: 2, 3: 4, 4: 8, 5: 16 }
const millisecondsByUnit: Record<Settings['intervalUnit'], number> = {
  days: 86_400_000,
  minutes: 60_000,
}

export function gradeCard(
  card: Card,
  correct: boolean,
  unit: Settings['intervalUnit'],
  answeredAt: number,
): Card {
  const box = correct ? nextBox[card.box] : 1
  const dueAt = answeredAt + intervalByBox[box] * millisecondsByUnit[unit]
  return { ...card, box, dueAt }
}

export function isDue(card: Pick<Card, 'dueAt'>, now: number): boolean {
  return card.dueAt <= now
}

export function getDueCards(cards: readonly Card[], deckId: string, now: number): Card[] {
  return cards
    .filter((card) => card.deckId === deckId && isDue(card, now))
    .sort((a, b) => a.dueAt - b.dueAt || compareIds(a.id, b.id))
}

function compareIds(first: string, second: string): number {
  if (first < second) return -1
  if (first > second) return 1
  return 0
}

export function getNextDueAt(cards: readonly Card[], deckId: string | undefined, now: number): number | undefined {
  let nextDueAt: number | undefined

  for (const card of cards) {
    if ((deckId !== undefined && card.deckId !== deckId) || isDue(card, now)) continue

    if (nextDueAt === undefined || card.dueAt < nextDueAt) nextDueAt = card.dueAt
  }

  return nextDueAt
}
