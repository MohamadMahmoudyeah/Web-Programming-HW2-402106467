import type { Library } from './library'
import type { Card, Settings, StudySession } from './models'
import { getDueCards, gradeCard } from './scheduling'

export type StudyAction =
  | { type: 'start'; deckId: string }
  | { type: 'reveal'; session: StudySession }
  | { type: 'finish'; session: StudySession }
  | { type: 'grade'; session: StudySession; correct: boolean }

export type StudyResult = Pick<StudySession, 'deckId' | 'correctCount' | 'wrongCount' | 'changedBoxCount'> & {
  successRate: number
  durationMs: number
}

type StudyUpdate = { activeSession: StudySession | undefined; result?: StudyResult }

export function getCurrentStudyCard(session: StudySession, cards: readonly Card[]): Card | undefined {
  const currentId = session.cardIds[session.currentIndex]
  return cards.find((card) => card.id === currentId && card.deckId === session.deckId)
}

function finishStudy(session: StudySession, now: number): StudyUpdate {
  const { deckId, correctCount, wrongCount, changedBoxCount, startedAt } = session
  const answered = correctCount + wrongCount
  return {
    activeSession: undefined,
    result: {
      deckId,
      correctCount,
      wrongCount,
      changedBoxCount,
      successRate: answered ? (correctCount / answered) * 100 : 0,
      durationMs: Math.max(0, now - startedAt),
    },
  }
}

export function applyStudyAction(
  library: Library,
  session: StudySession | undefined,
  unit: Settings['intervalUnit'],
  action: StudyAction,
  now: number,
): (StudyUpdate & Pick<Library, 'cards'>) | undefined {
  const { cards } = library
  if (action.type === 'start') {
    if (session || !library.decks.some(({ id }) => id === action.deckId)) return

    const cardIds = getDueCards(cards, action.deckId, now).map(({ id }) => id)
    if (!cardIds.length) return

    return {
      cards,
      activeSession: {
        deckId: action.deckId,
        cardIds,
        currentIndex: 0,
        correctCount: 0,
        wrongCount: 0,
        changedBoxCount: 0,
        startedAt: now,
        phase: 'question',
      },
    }
  }

  // Each transition replaces the session object after it is saved. Old views can no longer act on it.
  if (!session || action.session !== session) return
  if (action.type === 'finish') return { cards, ...finishStudy(session, now) }

  const card = getCurrentStudyCard(session, cards)
  if (!card) return

  if (action.type === 'reveal') {
    if (session.phase === 'question') return { cards, activeSession: { ...session, phase: 'answer' } }
    return
  }
  if (session.phase !== 'answer') return

  const nextCard = gradeCard(card, action.correct, unit, now)
  const nextCards = cards.map((entry) => entry.id === card.id ? nextCard : entry)
  const nextSession: StudySession = {
    ...session,
    currentIndex: session.currentIndex + 1,
    correctCount: session.correctCount + Number(action.correct),
    wrongCount: session.wrongCount + Number(!action.correct),
    changedBoxCount: session.changedBoxCount + Number(card.box !== nextCard.box),
    phase: 'question',
  }
  const update = nextSession.currentIndex === nextSession.cardIds.length
    ? finishStudy(nextSession, now)
    : { activeSession: nextSession }
  return { cards: nextCards, ...update }
}

export function reconcileStudy(library: Library, session: StudySession | undefined, now: number): StudyUpdate {
  if (!session || !library.decks.some(({ id }) => id === session.deckId)) {
    return { activeSession: undefined }
  }

  const answered = session.cardIds.slice(0, session.currentIndex)
  const pending = session.cardIds.slice(session.currentIndex)
  const validIds = new Set(library.cards.filter((card) => card.deckId === session.deckId).map(({ id }) => id))
  const remaining = pending.filter((id) => validIds.has(id))

  if (!remaining.length) return finishStudy(session, now)
  if (remaining.length === pending.length) return { activeSession: session }

  return {
    activeSession: {
      ...session,
      cardIds: [...answered, ...remaining],
      phase: remaining[0] === pending[0] ? session.phase : 'question',
    },
  }
}
