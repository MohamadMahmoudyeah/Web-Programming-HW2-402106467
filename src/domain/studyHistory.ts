import type { LibraryCard } from './library'
import { finishStudy, getCurrentStudyCard } from './study'
import type { ActiveStudySession } from './study'

type ReviewProgress = Pick<LibraryCard, 'box' | 'dueAt'>

export type StudyHistoryEntry = {
  deckId: string
  startedAt: number
  cardId: string
  before: ReviewProgress
  after: ReviewProgress
  correct: boolean
  applied: boolean
}

export type StudyHistoryAction =
  | { type: 'undo'; session: ActiveStudySession }
  | { type: 'redo'; session: ActiveStudySession }

export function recordStudyGrade(
  session: ActiveStudySession,
  previousCards: readonly LibraryCard[],
  nextCards: readonly LibraryCard[],
  correct: boolean,
): StudyHistoryEntry | undefined {
  if (session.mode === 'timed') return

  const card = getCurrentStudyCard(session, previousCards)
  const graded = nextCards.find(({ id }) => id === card?.id)
  if (!card || !graded) return

  return {
    deckId: session.deckId,
    startedAt: session.startedAt,
    cardId: card.id,
    before: { box: card.box, dueAt: card.dueAt },
    after: { box: graded.box, dueAt: graded.dueAt },
    correct,
    applied: true,
  }
}

export function getStudyHistoryDirection(
  session: ActiveStudySession | undefined,
  cards: readonly LibraryCard[],
  entry: StudyHistoryEntry | undefined,
): StudyHistoryAction['type'] | undefined {
  if (!session || session.mode === 'timed' || !entry) return
  if (session.deckId !== entry.deckId || session.startedAt !== entry.startedAt) return

  const index = entry.applied ? session.currentIndex - 1 : session.currentIndex
  if (session.cardIds[index] !== entry.cardId) return

  const card = cards.find(({ id, deckId }) => id === entry.cardId && deckId === entry.deckId)
  const expected = entry.applied ? entry.after : entry.before
  if (!card || card.box !== expected.box || card.dueAt !== expected.dueAt) return

  return entry.applied ? 'undo' : 'redo'
}

export function applyStudyHistory(
  session: ActiveStudySession | undefined,
  cards: LibraryCard[],
  entry: StudyHistoryEntry | undefined,
  action: StudyHistoryAction,
  now: number,
) {
  if (!session || action.session !== session || !entry) return
  if (action.type !== getStudyHistoryDirection(session, cards, entry)) return

  const redoing = action.type === 'redo'
  const step = redoing ? 1 : -1
  const changedBox = entry.before.box !== entry.after.box
  const nextSession: ActiveStudySession = {
    ...session,
    currentIndex: session.currentIndex + step,
    correctCount: session.correctCount + step * Number(entry.correct),
    wrongCount: session.wrongCount + step * Number(!entry.correct),
    changedBoxCount: session.changedBoxCount + step * Number(changedBox),
    phase: redoing ? 'question' : 'answer',
  }
  const progress = redoing ? entry.after : entry.before
  const nextCards = cards.map((card) => card.id === entry.cardId ? { ...card, ...progress } : card)
  const next = nextSession.currentIndex === nextSession.cardIds.length
    ? finishStudy(nextSession, now)
    : { activeSession: nextSession, result: undefined }

  return { ...next, cards: nextCards, history: { ...entry, applied: redoing } }
}
