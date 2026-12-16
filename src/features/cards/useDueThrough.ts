import { useCallback, useSyncExternalStore } from 'react'
import type { Card } from '../../domain/models'
import { getNextDueAt, isDue } from '../../domain/scheduling'

const maxTimeoutMs = 2_147_483_647

export function useDueThrough(cards: readonly Card[]): number {
  const getSnapshot = useCallback(() => {
    const now = Date.now()
    // This cutoff classifies the same cards as now and stays stable between deadlines.
    let cutoff = -Infinity
    for (const card of cards) {
      if (isDue(card, now) && card.dueAt > cutoff) cutoff = card.dueAt
    }
    return cutoff
  }, [cards])

  const subscribe = useCallback((notify: () => void) => {
    let timeout: ReturnType<typeof setTimeout> | undefined

    function refresh() {
      clearTimeout(timeout)
      const now = Date.now()
      const next = getNextDueAt(cards, undefined, now)
      if (next !== undefined) {
        timeout = setTimeout(refresh, Math.min(next - now, maxTimeoutMs))
      }
      notify()
    }

    document.addEventListener('visibilitychange', refresh)
    refresh()
    return () => {
      clearTimeout(timeout)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [cards])

  return useSyncExternalStore(subscribe, getSnapshot)
}
