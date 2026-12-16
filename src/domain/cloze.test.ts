import { describe, expect, it } from 'vitest'
import { clozeCardFields, parseCloze, saveClozeSource, suggestClozeMapping } from './cloze'
import type { ClozeSource } from './cloze'
import { deleteCard, deleteDeck, editCard } from './library'
import type { Library } from './library'
import { applyStudyAction, reconcileStudy } from './study'

const empty: Library = { decks: [{ id: 'deck', name: 'Network' }], cards: [] }

function save(library: Library, text: string, mapping: (string | null | undefined)[], ids: string[], sourceId?: string) {
  const generated = ids.values()
  return saveClozeSource(library, {
    deckId: 'deck', sourceId, text, mapping, now: 1_000, newId: () => generated.next().value ?? '',
  })
}

function requireLibrary(result: ReturnType<typeof save>): Library {
  if (!result.library) throw new Error(result.error)
  return result.library
}

function getSource(library: Library): ClozeSource {
  const source = library.clozeSources?.[0]
  if (!source) throw new Error('Expected a Cloze source')
  return source
}

function findCard(library: Library, id: string) {
  const card = library.cards.find((entry) => entry.id === id)
  if (!card) throw new Error(`Missing card ${id}`)
  return card
}

const original = () => requireLibrary(save(empty, '[[A]] [[B]]', [null, null], ['source', 'a', 'b']))
const times = (library: Library, id: string) => {
  const { box, dueAt } = findCard(library, id)
  return { id, box, dueAt }
}

describe('Cloze syntax and rendering', () => {
  it.each(['plain', '[[]]', '[[ \t ]]', '[[A', 'A]]', '[[A [[B]]]]', '[[A]', '[A]]'])(
    'rejects malformed source %j without making cards',
    (text) => {
      expect(parseCloze(text)).toHaveProperty('error')
      expect(save(empty, text, [], [])).toEqual({ error: parseCloze(text).error })
      expect(empty.cards).toEqual([])
    },
  )

  it('replaces only the target in each question and identifies the same answer in context', () => {
    const { parsed } = parseCloze('آغاز [[A]] و [[B]] پایان')
    if (!parsed) throw new Error('Expected valid Cloze syntax')

    expect(clozeCardFields(parsed, 0)).toEqual({ question: 'آغاز […] و B پایان', answer: 'آغاز «A» و B پایان' })
    expect(clozeCardFields(parsed, 1)).toEqual({ question: 'آغاز A و […] پایان', answer: 'آغاز A و «B» پایان' })
  })
})

describe('Cloze identity and mutations', () => {
  it('preserves identities and exact progress through C1 insertion, text edit, reorder, and removal', () => {
    const created = original()
    let library: Library = {
      ...created,
      cards: [{ ...findCard(created, 'a'), box: 2, dueAt: 100_000 }, { ...findCard(created, 'b'), box: 4, dueAt: 900_000 }],
    }
    const a = times(library, 'a')
    const b = times(library, 'b')
    const x = { id: 'x', box: 1, dueAt: 1_000 }

    for (const { text, blanks, ids } of [
      { text: '[[X]] [[A]] [[B]]', blanks: ['X', 'A', 'B'], ids: ['x'] },
      { text: 'آغاز [[X]] [[A]] و [[B]] پایان', blanks: ['X', 'A', 'B'], ids: [] },
      { text: 'آغاز [[B]] و [[X]] [[A]] پایان', blanks: ['B', 'X', 'A'], ids: [] },
      { text: 'آغاز [[B]] و [[X]] پایان', blanks: ['B', 'X'], ids: [] },
    ]) {
      const source = getSource(library)
      library = requireLibrary(save(library, text, suggestClozeMapping(source, blanks), ids, source.id))

      expect(times(library, 'b')).toEqual(b)
      expect(times(library, 'x')).toEqual(x)
      if (blanks.includes('A')) expect(times(library, 'a')).toEqual(a)
    }
    expect(getSource(library).cardIds).toEqual(['b', 'x'])
    expect(library.cards.some((card) => card.id === 'a')).toBe(false)
  })

  it('requires explicit matching for repeated text and a changed blank', () => {
    const previous = requireLibrary(save(empty, 'قبل [[A]] بعد [[A]]', [null, null], ['source', 'a', 'b']))
    const library: Library = {
      ...previous,
      cards: [{ ...findCard(previous, 'a'), box: 2, dueAt: 50 }, { ...findCard(previous, 'b'), box: 4, dueAt: 90 }],
    }
    const source = getSource(library)
    expect(suggestClozeMapping(source, ['A', 'A'])).toEqual([undefined, undefined])
    expect(suggestClozeMapping(source, ['A', 'Z'])).toEqual([undefined, undefined])
    expect(save(library, '[[A]] [[Z]]', [undefined, undefined], [], source.id)).toHaveProperty('error')
    expect(save(library, '[[A]] [[Z]]', ['a', 'a'], [], source.id)).toHaveProperty('error')
    expect(save(library, '[[A]] [[Z]]', ['a', 'wrong-source'], [], source.id)).toHaveProperty('error')

    const updated = requireLibrary(save(library, '[[A]] [[Z]]', ['b', 'a'], [], source.id))
    expect(getSource(updated).cardIds).toEqual(['b', 'a'])
    expect(findCard(updated, 'a')).toMatchObject({ answer: 'A «Z»', box: 2, dueAt: 50 })
    expect(findCard(updated, 'b')).toMatchObject({ answer: '«A» Z', box: 4, dueAt: 90 })
    expect(editCard(updated, 'a', { question: '?', answer: '!' })).toHaveProperty('error')
  })

  it('keeps both existing identities when a fresh blank is inserted in the middle', () => {
    const previous = original()
    const source = getSource(previous)
    const mapping = suggestClozeMapping(source, ['A', 'X', 'B'])
    expect(mapping).toEqual(['a', null, 'b'])

    const updated = requireLibrary(save(previous, '[[A]] [[X]] [[B]]', mapping, ['x'], source.id))
    expect(getSource(updated).cardIds).toEqual(['a', 'x', 'b'])
    expect(times(updated, 'a')).toEqual(times(previous, 'a'))
    expect(times(updated, 'b')).toEqual(times(previous, 'b'))
    expect(times(updated, 'x')).toEqual({ id: 'x', box: 1, dueAt: 1_000 })
  })

  it('keeps the removed blank as plain text and removes metadata when the last card is deleted', () => {
    const library = original()
    const updated = deleteCard(library, 'a')
    expect(getSource(updated)).toEqual({ ...getSource(library), text: 'A [[B]]', cardIds: ['b'] })
    expect(findCard(updated, 'b')).toEqual({ ...findCard(library, 'b'), question: 'A […]', answer: 'A «B»' })
    expect(deleteCard(updated, 'b')).toEqual({ ...empty, clozeSources: [] })
    expect(deleteDeck(library, 'deck')).toEqual({ decks: [], cards: [], clozeSources: [] })
  })

  it('removes a deleted answered Cloze ID from the active session without losing stats or the next card', () => {
    const library = original()
    const started = applyStudyAction(library, undefined, 'minutes', { type: 'start', deckId: 'deck' }, 1_000)?.activeSession
    if (!started) throw new Error('Expected a session')
    const revealed = applyStudyAction(library, started, 'minutes', { type: 'reveal', session: started }, 1_000)?.activeSession
    if (!revealed) throw new Error('Expected an answer')
    const graded = applyStudyAction(library, revealed, 'minutes', { type: 'grade', session: revealed, correct: true }, 1_000)
    if (!graded) throw new Error('Expected a graded card')
    expect(graded.cards[0].clozeSourceId).toBe('source')

    const updated = deleteCard({ ...library, cards: graded.cards }, 'a')
    expect(reconcileStudy(updated, graded.activeSession, 2_000, graded.cards).activeSession).toMatchObject({
      cardIds: ['b'], currentIndex: 0, correctCount: 1, changedBoxCount: 1, phase: 'question',
    })
  })
})
