import { describe, expect, it, vi } from 'vitest'
import { applyStudyAction, getCurrentStudyCard } from '../domain/study'
import type { ActiveStudySession, StudyAction } from '../domain/study'
import { loadSnapshot, saveSnapshot } from './snapshot'
import type { Snapshot } from './snapshot'

const fixture: Snapshot = {
  schemaVersion: 1,
  decks: [{ id: 'deck-1', name: 'شبکه' }],
  cards: [
    { id: 'card-1', deckId: 'deck-1', question: 'TCP؟', answer: 'پروتکل انتقال', box: 2, dueAt: 100 },
    { id: 'card-2', deckId: 'deck-1', question: 'UDP؟', answer: 'پروتکل دیتاگرام', box: 1, dueAt: 200 },
  ],
  settings: { intervalUnit: 'minutes' },
}

function memoryStorage(initial: string | null = null) {
  let raw = initial
  return {
    getItem: vi.fn(() => raw),
    setItem: vi.fn((_key: string, value: string) => { raw = value }),
  }
}

const emptySnapshot = { schemaVersion: 1, decks: [], cards: [], settings: { intervalUnit: 'days' } }

function transition(snapshot: Snapshot, action: StudyAction, now: number): Snapshot {
  const update = applyStudyAction(snapshot, snapshot.activeSession, snapshot.settings.intervalUnit, action, now)
  if (!update) throw new Error('Expected a study update')
  return { ...snapshot, cards: update.cards, activeSession: update.activeSession }
}

function sessionOf(snapshot: Snapshot): ActiveStudySession {
  if (!snapshot.activeSession) throw new Error('Expected an active session')
  return snapshot.activeSession
}

function afterFirstAnswer() {
  const started = transition(fixture, { type: 'start', deckId: 'deck-1' }, 300)
  const shown = transition(started, { type: 'reveal', session: sessionOf(started) }, 310)
  return transition(shown, { type: 'grade', session: sessionOf(shown), correct: true }, 320)
}

describe('loading the versioned snapshot', () => {
  it('starts normally when the key is absent and performs no write', () => {
    const storage = memoryStorage()
    expect(loadSnapshot(() => storage)).toEqual({ snapshot: emptySnapshot })
    expect(storage.getItem).toHaveBeenCalledWith('leitner:v1')
    expect(storage.setItem).not.toHaveBeenCalled()
  })

  it.each([
    { raw: '{"schemaVersion":1,', issue: 'invalid-json' },
    { raw: JSON.stringify({ ...fixture, schemaVersion: 2 }), issue: 'unknown-version' },
  ])('keeps the raw data on $issue', ({ raw, issue }) => {
    const storage = memoryStorage(raw)
    expect(loadSnapshot(() => storage)).toEqual({ snapshot: emptySnapshot, issue })
    expect(storage.getItem()).toBe(raw)
    expect(storage.setItem).not.toHaveBeenCalled()
  })

  it('drops only the card without a box and preserves the surviving card and raw data', () => {
    const raw = JSON.stringify({
      ...fixture,
      cards: [{ ...fixture.cards[0], box: undefined }, fixture.cards[1]],
    })
    const storage = memoryStorage(raw)
    expect(loadSnapshot(() => storage)).toEqual({
      snapshot: { ...fixture, cards: [fixture.cards[1]] },
      issue: 'partial',
    })
    expect(storage.getItem()).toBe(raw)
    expect(storage.setItem).not.toHaveBeenCalled()
  })

  it('keeps the first valid ID and name and discards orphan, duplicate, and invalid cards', () => {
    const storage = memoryStorage(JSON.stringify({
      ...fixture,
      decks: [
        ...fixture.decks,
        { id: 'deck-1', name: 'تکراری' },
        { id: 'deck-2', name: ' شبکه ' },
      ],
      cards: [
        ...fixture.cards,
        { ...fixture.cards[0], question: 'تکراری' },
        { ...fixture.cards[0], id: 'orphan', deckId: 'deck-2' },
        { ...fixture.cards[0], id: 'invalid-time', dueAt: 1e20 },
        { ...fixture.cards[0], id: 'invalid-box', box: 6 },
      ],
    }))
    expect(loadSnapshot(() => storage)).toEqual({ snapshot: fixture, issue: 'partial' })
    expect(storage.setItem).not.toHaveBeenCalled()
  })

  it('retains the library when settings are invalid and restores the default unit', () => {
    const storage = memoryStorage(JSON.stringify({ ...fixture, settings: { intervalUnit: 'hours' } }))
    expect(loadSnapshot(() => storage)).toEqual({
      snapshot: { ...fixture, settings: { intervalUnit: 'days' } },
      issue: 'partial',
    })
  })

  it('handles a denied storage property or getItem call', () => {
    function denyAccess(): never {
      throw new Error('denied')
    }
    const storage = { ...memoryStorage(), getItem: denyAccess }
    const unavailable = { snapshot: emptySnapshot, issue: 'unavailable' }
    expect(loadSnapshot(denyAccess)).toEqual(unavailable)
    expect(loadSnapshot(() => storage)).toEqual(unavailable)
    expect(storage.setItem).not.toHaveBeenCalled()
  })
})

describe('saving the versioned snapshot', () => {
  it('writes decks, cards, and settings together and restores them on the next read', () => {
    const storage = memoryStorage()
    expect(saveSnapshot(fixture, () => storage)).toBe(true)
    expect(storage.setItem).toHaveBeenCalledExactlyOnceWith('leitner:v1', JSON.stringify(fixture))
    expect(loadSnapshot(() => storage)).toEqual({ snapshot: fixture })
  })

  it('reports a failed write and keeps the previous saved value', () => {
    const raw = JSON.stringify(fixture)
    const storage = memoryStorage(raw)
    storage.setItem.mockImplementation(() => { throw new Error('quota') })

    expect(saveSnapshot({ ...fixture, cards: [] }, () => storage)).toBe(false)
    expect(storage.getItem()).toBe(raw)
    expect(loadSnapshot(() => storage)).toEqual({ snapshot: fixture })
  })
})

describe('persisting an active study session', () => {
  it('continues a legacy normal session without the mode field', () => {
    const graded = afterFirstAnswer()
    const { mode, ...legacy } = sessionOf(graded)
    expect(mode).toBe('normal')
    const storage = memoryStorage(JSON.stringify({ ...graded, activeSession: legacy }))
    const recovered = loadSnapshot(() => storage)
    expect(recovered.issue).toBeUndefined()
    expect(transition(recovered.snapshot, { type: 'reveal', session: sessionOf(recovered.snapshot) }, 500).activeSession)
      .toMatchObject({ currentIndex: 1, phase: 'answer', correctCount: 1 })
  })

  it('keeps timed mode and timeout stats through reload while omitting the current deadline', () => {
    const snapshot = transition(fixture, { type: 'start', deckId: 'deck-1', mode: 'timed' }, 300)
    const timeout = applyStudyAction(
      snapshot, snapshot.activeSession, 'minutes', { type: 'timeout', session: sessionOf(snapshot) }, 15_300, 15_300,
    )
    expect(timeout?.activeSession).toMatchObject({ mode: 'timed', timeoutCount: 1, wrongCount: 1, currentIndex: 1 })
    const updated = { ...snapshot, cards: timeout?.cards, activeSession: timeout?.activeSession }
    const raw = JSON.stringify(updated)
    expect(raw).not.toContain('deadline')
    expect(loadSnapshot(() => memoryStorage(raw))).toEqual({ snapshot: updated })
  })

  it('recovers the library when the timed session counts more expirations than wrong answers', () => {
    const snapshot = transition(fixture, { type: 'start', deckId: 'deck-1', mode: 'timed' }, 300)
    const raw = JSON.stringify({ ...snapshot, activeSession: { ...snapshot.activeSession, timeoutCount: 1 } })
    expect(loadSnapshot(() => memoryStorage(raw))).toEqual({ snapshot: fixture, issue: 'partial' })
  })

  it('loads an earlier healthy snapshot without an activeSession field', () => {
    const storage = memoryStorage(JSON.stringify(fixture))
    expect(loadSnapshot(() => storage)).toEqual({ snapshot: fixture })
    expect(storage.setItem).not.toHaveBeenCalled()
  })

  it.each(['question', 'answer'])('restores the second card in the %s phase after grading the first', (phase) => {
    const graded = afterFirstAnswer()
    const snapshot = phase === 'answer' ? transition(graded, { type: 'reveal', session: sessionOf(graded) }, 340) : graded
    const storage = memoryStorage()
    expect(saveSnapshot(snapshot, () => storage)).toBe(true)
    expect(storage.setItem).toHaveBeenCalledExactlyOnceWith('leitner:v1', JSON.stringify(snapshot))

    const loaded = loadSnapshot(() => storage)
    expect(loaded.issue).toBeUndefined()
    const session = sessionOf(loaded.snapshot)
    expect(session).toMatchObject({ currentIndex: 1, correctCount: 1, wrongCount: 0, changedBoxCount: 1, startedAt: 300, phase })
    expect(getCurrentStudyCard(session, loaded.snapshot.cards)?.id).toBe('card-2')
    expect(loaded.snapshot.cards[0]).toMatchObject({ id: 'card-1', box: 3, dueAt: 240_320 })
  })

  it.each([
    { currentIndex: 2 },
    { cardIds: ['card-1', 'missing'] },
    { cardIds: ['card-1', 'card-1'] },
    { changedBoxCount: 2 },
    { phase: 'finished' },
  ])('recovers the healthy library and retains raw data when only the session is invalid (%j)', (damage) => {
    const graded = afterFirstAnswer()
    const raw = JSON.stringify({ ...graded, activeSession: { ...graded.activeSession, ...damage } })
    const storage = memoryStorage(raw)
    expect(loadSnapshot(() => storage)).toEqual({
      snapshot: { ...fixture, cards: graded.cards },
      issue: 'partial',
    })
    expect(storage.getItem()).toBe(raw)
    expect(storage.setItem).not.toHaveBeenCalled()
  })

  it('restores the pending card when a previously answered card is no longer in the library', () => {
    const graded = afterFirstAnswer()
    const withDeletedCard = { ...graded, cards: graded.cards.slice(1) }
    const storage = memoryStorage(JSON.stringify(withDeletedCard))
    expect(loadSnapshot(() => storage)).toEqual({ snapshot: withDeletedCard })
  })

  it('leaves both the graded card and the active position unchanged when writing the next transition fails', () => {
    const graded = afterFirstAnswer()
    const shown = transition(graded, { type: 'reveal', session: sessionOf(graded) }, 340)
    const raw = JSON.stringify(shown)
    const storage = memoryStorage(raw)
    storage.setItem.mockImplementation(() => { throw new Error('quota') })
    const wouldFinish = transition(shown, { type: 'grade', session: sessionOf(shown), correct: false }, 350)

    expect(saveSnapshot(wouldFinish, () => storage)).toBe(false)
    expect(storage.getItem()).toBe(raw)
    expect(loadSnapshot(() => storage)).toEqual({ snapshot: shown })
  })
})
