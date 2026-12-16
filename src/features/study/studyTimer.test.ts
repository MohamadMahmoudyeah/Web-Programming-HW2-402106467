import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTimedTurn, getCountdown, observeStudyTimer } from './studyTimer'

class TestVisibility extends EventTarget {
  visibilityState: DocumentVisibilityState = 'visible'

  change(state: DocumentVisibilityState) {
    this.visibilityState = state
    this.dispatchEvent(new Event('visibilitychange'))
  }
}

function observe(visibility = new TestVisibility()) {
  const claimTurn = vi.fn(() => createTimedTurn(Date.now()))
  const onTick = vi.fn()
  const onExpire = vi.fn()
  const stop = observeStudyTimer({ visibility, claimTurn, onTick, onExpire })
  return { claimTurn, onTick, onExpire, stop }
}

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000 })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('timed turn clock', () => {
  it('warns at exactly five seconds remaining and expires at 15,000ms, once', () => {
    const visibility = new TestVisibility()
    const clock = observe(visibility)
    expect(clock.onTick).toHaveBeenLastCalledWith({ seconds: 15, warning: false })
    vi.advanceTimersByTime(9_999)
    expect(clock.onTick).toHaveBeenLastCalledWith({ seconds: 6, warning: false })
    vi.advanceTimersByTime(1)
    expect(clock.onTick).toHaveBeenLastCalledWith({ seconds: 5, warning: true })
    vi.advanceTimersByTime(4_999)
    expect(clock.onExpire).not.toHaveBeenCalled()
    expect(getCountdown({ deadline: 16_000 }, Date.now())).toEqual({ seconds: 1, warning: true })
    vi.advanceTimersByTime(1)
    expect(clock.onTick).toHaveBeenLastCalledWith({ seconds: 0, warning: true })
    expect(clock.onExpire).toHaveBeenCalledExactlyOnceWith({ deadline: 16_000 })
    visibility.change('visible')
    vi.advanceTimersByTime(30_000)
    expect(clock.onExpire).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('uses wall time on visibility changes even when no background ticks ran', () => {
    const visibility = new TestVisibility()
    const clock = observe(visibility)
    visibility.change('hidden')
    vi.setSystemTime(20_000)
    expect(clock.onExpire).not.toHaveBeenCalled()
    visibility.change('visible')
    expect(clock.onExpire).toHaveBeenCalledExactlyOnceWith({ deadline: 16_000 })
    expect(clock.claimTurn).toHaveBeenCalledTimes(1)
  })

  it('gives a new card a full fifteen seconds from its first visible display', () => {
    const visibility = new TestVisibility()
    visibility.change('hidden')
    const clock = observe(visibility)
    vi.advanceTimersByTime(30_000)
    expect(clock.claimTurn).not.toHaveBeenCalled()
    expect(clock.onExpire).not.toHaveBeenCalled()
    visibility.change('visible')
    expect(clock.onTick).toHaveBeenLastCalledWith({ seconds: 15, warning: false })
    vi.advanceTimersByTime(14_999)
    expect(clock.onExpire).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(clock.onExpire).toHaveBeenCalledExactlyOnceWith({ deadline: 46_000 })
  })

  it('clears interval, timeout, and listener on cleanup and ignores callbacks already queued', () => {
    const visibility = new TestVisibility()
    const remove = vi.spyOn(visibility, 'removeEventListener')
    const deadlines = vi.spyOn(globalThis, 'setTimeout')
    const ticks = vi.spyOn(globalThis, 'setInterval')
    const clock = observe(visibility)
    expect(vi.getTimerCount()).toBe(2)
    clock.stop()
    expect(remove).toHaveBeenCalledWith('visibilitychange', expect.any(Function))
    expect(vi.getTimerCount()).toBe(0)
    vi.setSystemTime(20_000)
    for (const callback of [deadlines.mock.calls[0]?.[0], ticks.mock.calls[0]?.[0]]) {
      if (typeof callback !== 'function') throw new Error('Expected a queued timer callback')
      callback()
    }
    visibility.change('visible')
    expect(clock.onExpire).not.toHaveBeenCalled()
    expect(clock.onTick).toHaveBeenCalledTimes(1)
  })
})
