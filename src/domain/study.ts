import type { Library, LibraryCard } from './library'
import type { Settings, StudySession } from './models'
import { getDueCards, gradeCard } from './scheduling'

export type StudyMode = 'normal' | 'timed'
export type ActiveStudySession = StudySession & (
  | { mode?: 'normal'; timeoutCount?: never }
  | { mode: 'timed'; timeoutCount: number }
)

export type StudyAction =
  | { type: 'start'; deckId: string; mode?: StudyMode }
  | { type: 'reveal'; session: ActiveStudySession }
  | { type: 'finish'; session: ActiveStudySession }
  | { type: 'grade'; session: ActiveStudySession; correct: boolean }
  | { type: 'timeout'; session: ActiveStudySession }

export type StudyResult = Pick<StudySession, 'deckId' | 'correctCount' | 'wrongCount' | 'changedBoxCount'> & {
  successRate: number
  durationMs: number
  timeoutCount?: number
}

type StudyUpdate = { activeSession: ActiveStudySession | undefined; result?: StudyResult }

export function isDeadlineReached(deadline: number, now: number): boolean {
  return now >= deadline
}

export function isSameStudyTurn(previous: ActiveStudySession | undefined, next: ActiveStudySession | undefined): boolean {
  return previous !== undefined && next !== undefined
    && previous.mode === next.mode && previous.deckId === next.deckId
    && previous.startedAt === next.startedAt
    && previous.cardIds[previous.currentIndex] === next.cardIds[next.currentIndex]
}

export function getCurrentStudyCard(session: StudySession, cards: readonly LibraryCard[]): LibraryCard | undefined {
  const currentId = session.cardIds[session.currentIndex]
  return cards.find((card) => card.id === currentId && card.deckId === session.deckId)
}

export function finishStudy(session: ActiveStudySession, now: number): StudyUpdate {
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
      ...(session.mode === 'timed' ? { timeoutCount: session.timeoutCount } : {}),
    },
  }
}

export function applyStudyAction(
  library: Library,
  session: ActiveStudySession | undefined,
  unit: Settings['intervalUnit'],
  action: StudyAction,
  now: number,
  deadline?: number,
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
        ...(action.mode === 'timed' ? { mode: 'timed', timeoutCount: 0 } : { mode: 'normal' }),
      },
    }
  }

  if (!session || action.session !== session) return
  const expired = session.mode === 'timed' && deadline !== undefined && isDeadlineReached(deadline, now)
  if (!expired && action.type === 'finish') return { cards, ...finishStudy(session, now) }
  if (session.mode === 'timed' && deadline === undefined) return

  const card = getCurrentStudyCard(session, cards)
  if (!card) return

  if (!expired && action.type === 'reveal') {
    if (session.phase === 'question') return { cards, activeSession: { ...session, phase: 'answer' } }
    return
  }
  if (!expired && (action.type !== 'grade' || session.phase !== 'answer')) return

  const correct = !expired && action.type === 'grade' && action.correct
  const { box, dueAt } = gradeCard(card, correct, unit, now)
  const nextCard = { ...card, box, dueAt }
  const nextCards = cards.map((entry) => entry.id === card.id ? nextCard : entry)
  const nextSession: ActiveStudySession = {
    ...session,
    currentIndex: session.currentIndex + 1,
    correctCount: session.correctCount + Number(correct),
    wrongCount: session.wrongCount + Number(!correct),
    changedBoxCount: session.changedBoxCount + Number(card.box !== nextCard.box),
    phase: 'question',
  }
  if (nextSession.mode === 'timed' && expired) nextSession.timeoutCount += 1
  const update = nextSession.currentIndex === nextSession.cardIds.length
    ? finishStudy(nextSession, now)
    : { activeSession: nextSession }
  return { cards: nextCards, ...update }
}

export function reconcileStudy(
  library: Library,
  session: ActiveStudySession | undefined,
  now: number,
  previousCards?: readonly LibraryCard[],
): StudyUpdate {
  if (!session || !library.decks.some(({ id }) => id === session.deckId)) {
    return { activeSession: undefined }
  }

  const validIds = new Set(library.cards.filter((card) => card.deckId === session.deckId).map(({ id }) => id))
  const removedClozeIds = new Set(previousCards?.filter((card) => card.clozeSourceId && !validIds.has(card.id)).map(({ id }) => id))
  const answered = session.cardIds.slice(0, session.currentIndex).filter((id) => !removedClozeIds.has(id))
  const pending = session.cardIds.slice(session.currentIndex)
  const remaining = pending.filter((id) => validIds.has(id))

  if (!remaining.length) return finishStudy(session, now)
  if (remaining.length === pending.length && answered.length === session.currentIndex) return { activeSession: session }

  return {
    activeSession: {
      ...session,
      cardIds: [...answered, ...remaining],
      currentIndex: answered.length,
      phase: remaining[0] === pending[0] ? session.phase : 'question',
    },
  }
}
