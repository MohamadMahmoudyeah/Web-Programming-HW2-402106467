import { parseCloze } from './cloze'
import type { Library } from './library'

type QuizCard = { id: string; question: string; correctAnswer: string }

type QuizAnswer = {
  card: QuizCard
  userAnswer: string
  correct: boolean
}

export type QuizSession = {
  cards: readonly QuizCard[]
  currentIndex: number
  answers: readonly QuizAnswer[]
}

export function createQuiz(library: Library, deckId: string): QuizSession | undefined {
  const clozeAnswers = new Map<string, string>()
  for (const source of library.clozeSources ?? []) {
    if (source.deckId !== deckId) continue

    const parsed = parseCloze(source.text).parsed
    if (!parsed) return

    for (const [index, id] of source.cardIds.entries()) {
      const answer = parsed.blanks[index]
      if (answer === undefined) return
      clozeAnswers.set(id, answer)
    }
  }

  const cards: QuizCard[] = []
  for (const card of library.cards) {
    if (card.deckId !== deckId) continue

    const correctAnswer = card.clozeSourceId ? clozeAnswers.get(card.id) : card.answer
    if (correctAnswer === undefined) return
    cards.push({ id: card.id, question: card.question, correctAnswer })
  }

  return { cards, currentIndex: 0, answers: [] }
}

export function recordQuizAnswer(session: QuizSession, cardId: string, userAnswer: string): QuizSession {
  const card = session.cards[session.currentIndex]
  if (card?.id !== cardId || session.answers.length !== session.currentIndex) return session

  const correct = userAnswer.trim() === card.correctAnswer.trim()
  return { ...session, answers: [...session.answers, { card, userAnswer, correct }] }
}

export function advanceQuiz(session: QuizSession, cardId: string): QuizSession {
  if (session.cards[session.currentIndex]?.id !== cardId || !session.answers[session.currentIndex]) return session

  return { ...session, currentIndex: session.currentIndex + 1 }
}

export function summarizeQuiz(session: QuizSession) {
  const mistakes = session.answers.filter((answer) => !answer.correct)
  return { correct: session.answers.length - mistakes.length, incorrect: mistakes.length, mistakes }
}
