import type { Card } from './models'
import { isDue } from './scheduling'

export type DueFilter = 'all' | 'due' | 'not-due'

export function searchCards(cards: readonly Card[], query: string, filter: DueFilter, now: number): Card[] {
  const term = query.trim().toLowerCase()

  return cards.filter((card) => {
    if (filter === 'due' && !isDue(card, now)) return false
    if (filter === 'not-due' && isDue(card, now)) return false

    return !term || card.question.toLowerCase().includes(term) || card.answer.toLowerCase().includes(term)
  })
}
