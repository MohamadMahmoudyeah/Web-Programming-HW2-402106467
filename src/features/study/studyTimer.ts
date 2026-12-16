import { isDeadlineReached } from '../../domain/study'

const turnLengthMs = 15_000
const warningMs = 5_000
const tickMs = 100

export type TimedTurn = {
  readonly deadline: number
  failedTimeout?: string
}

export function createTimedTurn(now: number): TimedTurn {
  return { deadline: now + turnLengthMs }
}

export function getCountdown(turn: TimedTurn, now: number) {
  const remaining = Math.max(0, turn.deadline - now)
  return { seconds: Math.ceil(remaining / 1_000), warning: remaining <= warningMs }
}

export function observeStudyTimer({
  visibility,
  claimTurn,
  onTick,
  onExpire,
}: {
  visibility: EventTarget & { visibilityState: DocumentVisibilityState }
  claimTurn: () => TimedTurn | undefined
  onTick: (countdown: ReturnType<typeof getCountdown>) => void
  onExpire: (turn: TimedTurn) => void
}): () => void {
  let turn: TimedTurn | undefined
  let interval: ReturnType<typeof setInterval> | undefined
  let timeout: ReturnType<typeof setTimeout> | undefined
  let stopped = false

  function stop() {
    stopped = true
    clearInterval(interval)
    clearTimeout(timeout)
    visibility.removeEventListener('visibilitychange', refresh)
  }

  function refresh() {
    if (stopped) return
    if (!turn) {
      if (visibility.visibilityState !== 'visible') return
      turn = claimTurn()
      if (!turn) return
      interval = setInterval(refresh, tickMs)
    }

    const now = Date.now()
    onTick(getCountdown(turn, now))
    if (isDeadlineReached(turn.deadline, now)) {
      stop()
      onExpire(turn)
      return
    }

    timeout ??= setTimeout(() => {
      timeout = undefined
      refresh()
    }, turn.deadline - now)
  }

  visibility.addEventListener('visibilitychange', refresh)
  refresh()
  return stop
}
