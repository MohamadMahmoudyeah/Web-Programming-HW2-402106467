import { describe, expect, it } from 'vitest'
import type { Library, LibraryCard } from './library'
import { advanceQuiz, createQuiz, recordQuizAnswer, summarizeQuiz } from './quiz'

const first: LibraryCard = {
  id: 'a', deckId: 'lab', question: 'RFC?', answer: ' RFC ', box: 4, dueAt: 50_000,
}
const second: LibraryCard = {
  id: 'b', deckId: 'lab', question: 'TCP یا UDP؟', answer: 'UDP', box: 1, dueAt: 100,
}
const cloze: LibraryCard = {
  id: 'c', deckId: 'lab', question: 'نشانی با […] تعیین می‌شود.', answer: 'نشانی با «IP» تعیین می‌شود.',
  box: 2, dueAt: 2_000, clozeSourceId: 'source',
}
const library: Library = {
  decks: [{ id: 'lab', name: 'Lab' }, { id: 'other', name: 'Other' }],
  cards: [first, second, cloze, { ...first, id: 'x', deckId: 'other' }],
  clozeSources: [{ id: 'source', deckId: 'lab', text: 'نشانی با [[ IP ]] تعیین می‌شود.', cardIds: ['c'] }],
}

function startQuiz(source = library) {
  const session = createQuiz(source, 'lab')
  if (!session) throw new Error('Could not create quiz')
  return session
}

describe('written quiz', () => {
  it('takes an independent copy of all questions in the deck and uses the Cloze target text', () => {
    const editable = { ...first }
    const session = startQuiz({ ...library, cards: [editable, ...library.cards.slice(1)] })
    editable.question = 'Edited after the quiz started'
    editable.answer = 'A different answer'

    expect(session.cards).toEqual([
      { id: 'a', question: 'RFC?', correctAnswer: ' RFC ' },
      { id: 'b', question: 'TCP یا UDP؟', correctAnswer: 'UDP' },
      { id: 'c', question: 'نشانی با […] تعیین می‌شود.', correctAnswer: ' IP ' },
    ])
  })

  it('compares by trim and exact equality, and retains all three original fields for a mistake', () => {
    const before = JSON.stringify(library)
    let session = startQuiz()
    for (const [id, text] of [['a', '  RFC  '], ['b', 'udp'], ['c', 'IP']]) {
      session = advanceQuiz(recordQuizAnswer(session, id, text), id)
    }
    expect(session.currentIndex).toBe(3)
    expect(summarizeQuiz(session)).toEqual({
      correct: 2,
      incorrect: 1,
      mistakes: [{ card: { id: 'b', question: 'TCP یا UDP؟', correctAnswer: 'UDP' }, userAnswer: 'udp', correct: false }],
    })
    expect(JSON.stringify(library)).toBe(before)
  })

  it('rejects advance before submit and ignores repeated submits and stale actions', () => {
    const session = startQuiz()
    expect(advanceQuiz(session, 'a')).toBe(session)
    const answered = recordQuizAnswer(session, 'a', ' RFC ')
    expect(recordQuizAnswer(answered, 'a', 'incorrect duplicate')).toBe(answered)
    const advanced = advanceQuiz(answered, 'a')
    expect(recordQuizAnswer(advanced, 'a', 'stale')).toBe(advanced)
    expect(advanceQuiz(advanced, 'a')).toBe(advanced)
    expect(advanced.answers).toHaveLength(1)
  })

  it('handles both empty and single-card decks', () => {
    expect(startQuiz({ ...library, cards: [] }).cards).toEqual([])
    const session = startQuiz({ ...library, cards: [first] })
    const finished = advanceQuiz(recordQuizAnswer(session, 'a', '   '), 'a')
    expect(finished.currentIndex).toBe(1)
    expect(summarizeQuiz(finished)).toMatchObject({ correct: 0, incorrect: 1 })
    expect(recordQuizAnswer(finished, 'a', 'RFC')).toBe(finished)
  })

  it('rejects a missing Cloze mapping rather than comparing against the rendered sentence', () => {
    expect(createQuiz({ ...library, clozeSources: [] }, 'lab')).toBeUndefined()
  })
})
