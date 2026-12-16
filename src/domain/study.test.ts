import { describe, expect, it } from 'vitest'
import { deleteCard, deleteDeck } from './library'
import type { Library } from './library'
import type { Card, StudySession } from './models'
import { applyStudyAction, reconcileStudy } from './study'
import type { StudyAction } from './study'

const startAt = 1_000
const first: Card = { id: 'a', deckId: 'network', question: 'TCP?', answer: 'Transport', box: 5, dueAt: 500 }
const second: Card = { id: 'b', deckId: 'network', question: 'IP?', answer: 'Internet', box: 1, dueAt: 1_000 }
const third: Card = { id: 'c', deckId: 'network', question: 'UDP?', answer: 'Datagram', box: 2, dueAt: 1_000 }
const future: Card = { ...third, id: 'future', dueAt: 1_010 }
const library: Library = {
  decks: [{ id: 'network', name: 'Network' }, { id: 'web', name: 'Web' }, { id: 'empty', name: 'Empty' }],
  cards: [third, future, second, { ...first, id: 'web-a', deckId: 'web' }, first],
}

function step(state: Library, session: StudySession | undefined, action: StudyAction, now = startAt) {
  const update = applyStudyAction(state, session, 'minutes', action, now)
  if (!update) throw new Error('Expected a valid study transition')
  return update
}

function active(update: ReturnType<typeof step>) {
  if (!update.activeSession) throw new Error('Expected an active session')
  return update.activeSession
}

const start = () => active(step(library, undefined, { type: 'start', deckId: 'network' }))
const reveal = (state: Library, session: StudySession) =>
  active(step(state, session, { type: 'reveal', session }))

describe('normal study', () => {
  it('starts with a sorted queue of due cards in the selected deck and never adds newly due cards', () => {
    const session = start()
    expect(session).toMatchObject({ cardIds: ['a', 'b', 'c'], currentIndex: 0, phase: 'question' })

    const shown = reveal(library, session)
    const next = step(library, shown, { type: 'grade', session: shown, correct: true }, 2_000)
    expect(active(next).cardIds).toEqual(['a', 'b', 'c'])
    expect(next.cards).toContainEqual({ ...first, dueAt: 962_000 })
  })

  it('does not create a session for an empty deck or when the only card is in the future', () => {
    expect(applyStudyAction(library, undefined, 'minutes', { type: 'start', deckId: 'empty' }, startAt)).toBeUndefined()
    expect(applyStudyAction(
      { ...library, cards: [future] }, undefined, 'minutes', { type: 'start', deckId: 'network' }, startAt,
    )).toBeUndefined()
  })

  it('does not start a second session even for a different deck with a due card', () => {
    expect(applyStudyAction(library, start(), 'minutes', { type: 'start', deckId: 'web' }, startAt)).toBeUndefined()
  })

  it('rejects grading before reveal, repeated clicks, and callbacks from an older session view', () => {
    const question = start()
    expect(applyStudyAction(library, question, 'minutes', { type: 'grade', session: question, correct: true }, startAt)).toBeUndefined()
    const answer = reveal(library, question)
    const grade: StudyAction = { type: 'grade', session: answer, correct: true }
    const update = step(library, answer, grade)
    const next = active(update)
    expect(next).toMatchObject({ currentIndex: 1, correctCount: 1, wrongCount: 0, phase: 'question' })
    expect(applyStudyAction({ ...library, cards: update.cards }, next, 'minutes', grade, startAt)).toBeUndefined()
    expect(applyStudyAction(library, next, 'minutes', { type: 'reveal', session: question }, startAt)).toBeUndefined()
    expect(applyStudyAction(library, undefined, 'minutes', grade, startAt)).toBeUndefined()
  })

  it('returns a natural result and counts only real box changes', () => {
    let state = library
    let session = start()
    for (const [index, correct] of [true, false, true].entries()) {
      const answer = reveal(state, session)
      const update = step(state, answer, { type: 'grade', session: answer, correct }, 2_000 + index)
      state = { ...state, cards: update.cards }
      if (index < 2) {
        session = active(update)
        expect(session.changedBoxCount).toBe(0)
      } else {
        expect(update.activeSession).toBeUndefined()
        expect(update.result).toEqual({
          deckId: 'network', correctCount: 2, wrongCount: 1, changedBoxCount: 1,
          successRate: (2 / 3) * 100, durationMs: 1_002,
        })
      }
    }
    expect(state.cards).toContainEqual({ ...first, dueAt: 962_000 })
    expect(state.cards).toContainEqual({ ...second, dueAt: 62_001 })
    expect(state.cards).toContainEqual({ ...third, box: 3, dueAt: 242_002 })
    expect(state.cards).toContainEqual(future)
  })

  it('finishes with existing stats and leaves unanswered cards unmodified', () => {
    const shown = reveal(library, start())
    const graded = step(library, shown, { type: 'grade', session: shown, correct: false }, 1_500)
    const session = active(graded)
    const result = step({ ...library, cards: graded.cards }, session, { type: 'finish', session }, 3_000)
    expect(result.activeSession).toBeUndefined()
    expect(result.cards).toBe(graded.cards)
    expect(result.cards).toContainEqual(second)
    expect(result.cards).toContainEqual(third)
    expect(result.result).toMatchObject({ correctCount: 0, wrongCount: 1, changedBoxCount: 1, successRate: 0, durationMs: 2_000 })
  })

  it('shows zero percent for a session ended before any answer', () => {
    const session = start()
    expect(step(library, session, { type: 'finish', session }).result).toMatchObject({
      correctCount: 0, wrongCount: 0, successRate: 0, changedBoxCount: 0, durationMs: 0,
    })
  })
})

describe('reconciling study after library changes', () => {
  it('clears the active session when its deck is deleted and keeps it for other deck deletions', () => {
    const session = start()
    expect(reconcileStudy(deleteDeck(library, 'network'), session, 2_000)).toEqual({ activeSession: undefined })
    expect(reconcileStudy(deleteDeck(library, 'web'), session, 2_000).activeSession).toBe(session)
  })

  it('skips deleted current or waiting cards without recording responses', () => {
    const shown = reveal(library, start())
    const withoutWaiting = deleteCard(library, 'b')
    const updated = reconcileStudy(withoutWaiting, shown, 2_000)
    expect(updated.activeSession).toMatchObject({ cardIds: ['a', 'c'], phase: 'answer' })
    const withoutCurrent = deleteCard(withoutWaiting, 'a')
    expect(reconcileStudy(withoutCurrent, updated.activeSession, 2_000).activeSession).toMatchObject({
      cardIds: ['c'], currentIndex: 0, correctCount: 0, wrongCount: 0, phase: 'question',
    })
  })

  it('preserves answered history when a reviewed card is deleted and finishes when pending cards run out', () => {
    const shown = reveal(library, start())
    const graded = step(library, shown, { type: 'grade', session: shown, correct: true })
    const session = active(graded)
    const withoutAnswered = deleteCard({ ...library, cards: graded.cards }, 'a')
    expect(reconcileStudy(withoutAnswered, session, 2_000).activeSession).toBe(session)
    const withoutPending = deleteCard(deleteCard(withoutAnswered, 'b'), 'c')
    const completed = reconcileStudy(withoutPending, session, 2_000)
    expect(completed.activeSession).toBeUndefined()
    expect(completed.result).toMatchObject({ correctCount: 1, wrongCount: 0, successRate: 100 })
    expect(withoutPending.cards).toContainEqual(future)
  })
})
