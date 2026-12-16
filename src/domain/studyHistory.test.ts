import { describe, expect, it } from 'vitest'
import type { Library, LibraryCard } from './library'
import { applyStudyAction, reconcileStudy } from './study'
import type { ActiveStudySession, StudyAction } from './study'
import { applyStudyHistory, getStudyHistoryDirection, recordStudyGrade } from './studyHistory'
import type { StudyHistoryAction } from './studyHistory'

const first: LibraryCard = { id: 'a', deckId: 'deck', question: 'First', answer: 'Answer', box: 1, dueAt: 100 }
const target: LibraryCard = { id: 'b', deckId: 'deck', question: 'Second', answer: 'Answer', box: 3, dueAt: 200 }
const third: LibraryCard = { id: 'c', deckId: 'deck', question: 'Third', answer: 'Answer', box: 1, dueAt: 300 }
const fourth: LibraryCard = { id: 'd', deckId: 'deck', question: 'Fourth', answer: 'Answer', box: 1, dueAt: 400 }
const library: Library = { decks: [{ id: 'deck', name: 'Network' }], cards: [first, target, third, fourth] }

function studyStep(state: Library, session: ActiveStudySession | undefined, action: StudyAction) {
  const update = applyStudyAction(state, session, 'minutes', action, 1_000)
  if (!update?.activeSession) throw new Error('Expected an active review')
  return { cards: update.cards, session: update.activeSession }
}

function twoGrades() {
  const started = studyStep(library, undefined, { type: 'start', deckId: 'deck' })
  const firstAnswer = studyStep(library, started.session, { type: 'reveal', session: started.session })
  const firstGrade = studyStep(library, firstAnswer.session, { type: 'grade', session: firstAnswer.session, correct: true })
  const nextLibrary = { ...library, cards: firstGrade.cards }
  const secondAnswer = studyStep(nextLibrary, firstGrade.session, { type: 'reveal', session: firstGrade.session })
  const secondGrade = studyStep(nextLibrary, secondAnswer.session, { type: 'grade', session: secondAnswer.session, correct: false })
  const history = recordStudyGrade(secondAnswer.session, secondAnswer.cards, secondGrade.cards, false)
  if (!history) throw new Error('Expected a history entry')

  return { secondAnswer, secondGrade, history }
}

describe('normal review history', () => {
  it('undoes and replays a response including the original deadline and all counters', () => {
    const { secondAnswer, secondGrade, history } = twoGrades()
    expect(history).toMatchObject({ before: { box: 3, dueAt: 200 }, after: { box: 1, dueAt: 61_000 } })

    const undoAction: StudyHistoryAction = { type: 'undo', session: secondGrade.session }
    const undo = applyStudyHistory(secondGrade.session, secondGrade.cards, history, undoAction, 40_000)
    if (!undo?.activeSession) throw new Error('Expected an undone response')
    expect(undo.activeSession).toEqual(secondAnswer.session)
    expect(undo.activeSession).not.toBe(secondAnswer.session)
    expect(undo.cards).toEqual(secondAnswer.cards)
    expect(undo.cards[0]).toBe(secondGrade.cards[0])

    expect(applyStudyHistory(undo.activeSession, undo.cards, undo.history, undoAction, 80_000)).toBeUndefined()
    const redo = applyStudyHistory(undo.activeSession, undo.cards, undo.history, { type: 'redo', session: undo.activeSession }, 80_000)
    expect(redo?.cards).toEqual(secondGrade.cards)
    expect(redo?.activeSession).toEqual(secondGrade.session)
    expect(redo?.activeSession).not.toBe(secondGrade.session)
  })

  it('uses the live card and queue after unrelated edits and deletions', () => {
    const { secondGrade, history } = twoGrades()
    const changedTarget = {
      ...secondGrade.cards[1], question: 'Edited question', answer: 'Edited answer', clozeSourceId: 'source',
    }
    const changedFourth = { ...fourth, question: 'Edited fourth' }
    const changed: Library = {
      decks: [{ ...library.decks[0], name: 'Edited deck' }],
      cards: [secondGrade.cards[0], changedTarget, changedFourth],
    }
    const reconciled = reconcileStudy(changed, secondGrade.session, 1_500).activeSession
    if (!reconciled) throw new Error('Expected a reconciled session')

    const undo = applyStudyHistory(reconciled, changed.cards, history, { type: 'undo', session: reconciled }, 2_000)
    if (!undo?.activeSession) throw new Error('Expected an undone response')
    expect(undo.cards).toEqual([changed.cards[0], { ...changedTarget, box: 3, dueAt: 200 }, changedFourth])
    expect(undo.cards[2]).toBe(changedFourth)
    expect(undo.activeSession.cardIds).toEqual(['a', 'b', 'd'])
    expect(undo.activeSession.currentIndex).toBe(1)

    const redo = applyStudyHistory(undo.activeSession, undo.cards, undo.history, { type: 'redo', session: undo.activeSession }, 3_000)
    expect(redo?.cards).toEqual(changed.cards)
    expect(redo?.activeSession).toMatchObject({ cardIds: ['a', 'b', 'd'], currentIndex: 2, phase: 'question' })
  })

  it('rejects a deleted target, stale session callbacks, absent history, and timed review', () => {
    const { secondAnswer, secondGrade, history } = twoGrades()
    const session = secondGrade.session
    const cards = secondGrade.cards
    const deleted = cards.filter((card) => card.id !== target.id)
    expect(getStudyHistoryDirection(session, deleted, history)).toBeUndefined()
    expect(applyStudyHistory(session, deleted, history, { type: 'undo', session }, 2_000)).toBeUndefined()
    expect(applyStudyHistory(session, cards, history, { type: 'undo', session: secondAnswer.session }, 2_000)).toBeUndefined()
    expect(getStudyHistoryDirection(session, cards, undefined)).toBeUndefined()
    expect(getStudyHistoryDirection(undefined, cards, history)).toBeUndefined()

    const timed: ActiveStudySession = { ...session, mode: 'timed', timeoutCount: 0 }
    expect(recordStudyGrade(timed, cards, cards, true)).toBeUndefined()
    expect(applyStudyHistory(timed, cards, history, { type: 'undo', session: timed }, 2_000)).toBeUndefined()
    expect(applyStudyHistory(timed, cards, { ...history, applied: false }, { type: 'redo', session: timed }, 2_000)).toBeUndefined()
  })

  it('finishes on redo when the cards that used to follow the restored card were deleted', () => {
    const { secondGrade, history } = twoGrades()
    const undo = applyStudyHistory(
      secondGrade.session, secondGrade.cards, history, { type: 'undo', session: secondGrade.session }, 2_000,
    )
    if (!undo?.activeSession) throw new Error('Expected an undone response')

    const shortened = { ...library, cards: undo.cards.slice(0, 2) }
    const session = reconcileStudy(shortened, undo.activeSession, 3_000).activeSession
    if (!session) throw new Error('Expected the restored card to remain active')

    const redo = applyStudyHistory(session, shortened.cards, undo.history, { type: 'redo', session }, 4_000)
    expect(redo?.activeSession).toBeUndefined()
    expect(redo?.cards[1]).toEqual(secondGrade.cards[1])
    expect(redo?.result).toMatchObject({ correctCount: 1, wrongCount: 1, changedBoxCount: 2, successRate: 50, durationMs: 3_000 })
  })
})
