import { describe, expect, it } from 'vitest'
import type { Card } from '../domain/models'
import { parseBackup, readBackup, serializeBackup } from './backup'
import type { BackupIssue } from './backup'
import { loadSnapshot } from './snapshot'
import type { Snapshot } from './snapshot'

const deck = { id: 'deck-1', name: 'Network' }
const card: Card = {
  id: 'card-1', deckId: 'deck-1', question: 'TCP?', answer: 'پروتکل انتقال', box: 4, dueAt: 1_800_000_000_123,
}
const snapshot: Snapshot = {
  schemaVersion: 1,
  decks: [deck],
  cards: [card],
  settings: { intervalUnit: 'minutes' },
  activeSession: {
    mode: 'normal', deckId: 'deck-1', cardIds: ['card-1'], currentIndex: 0,
    correctCount: 0, wrongCount: 0, changedBoxCount: 0, phase: 'question', startedAt: 10_000,
  },
}
const portable = { schemaVersion: 1, decks: [deck], cards: [card] }

describe('portable JSON backups', () => {
  it('exports and imports the exact deck and card fields without local settings or session', async () => {
    const raw = serializeBackup(snapshot)
    expect(JSON.parse(raw)).toEqual(portable)
    expect(await readBackup({ text: async () => raw })).toEqual({ library: { decks: [deck], cards: [card] } })
  })

  it('accepts a versioned, empty library', () => {
    expect(parseBackup(serializeBackup({ decks: [], cards: [] }))).toEqual({ library: { decks: [], cards: [] } })
  })

  it('rejects incomplete JSON in full', () => {
    expect(parseBackup('{"schemaVersion":1,')).toEqual({ issue: 'invalid-json' })
  })

  const invalid: { name: string; value: unknown; issue: BackupIssue }[] = [
    { name: 'unsupported version', value: { ...portable, schemaVersion: 2 }, issue: 'unknown-version' },
    { name: 'non-object file', value: [], issue: 'shape' },
    { name: 'missing cards array', value: { ...portable, cards: undefined }, issue: 'shape' },
    { name: 'local snapshot', value: snapshot, issue: 'shape' },
    { name: 'blank deck name', value: { ...portable, decks: [{ ...deck, name: ' ' }] }, issue: 'deck' },
    { name: 'invalid card field', value: { ...portable, cards: [card, { ...card, id: 'card-2', answer: 4 }] }, issue: 'card' },
    { name: 'unknown card field', value: { ...portable, cards: [{ ...card, metadata: {} }] }, issue: 'card' },
    { name: 'invalid box', value: { ...portable, cards: [{ ...card, box: 6 }] }, issue: 'card' },
    { name: 'invalid dueAt', value: { ...portable, cards: [{ ...card, dueAt: 1.5 }] }, issue: 'card' },
    { name: 'duplicate deck id', value: { ...portable, decks: [deck, { ...deck, name: 'Web' }] }, issue: 'duplicate-deck-id' },
    { name: 'duplicate deck name', value: { ...portable, decks: [deck, { id: 'deck-2', name: ' nETWORK ' }] }, issue: 'duplicate-deck-name' },
    { name: 'duplicate card id', value: { ...portable, cards: [card, { ...card, question: 'UDP?' }] }, issue: 'duplicate-card-id' },
    { name: 'missing deck reference', value: { ...portable, cards: [card, { ...card, id: 'card-2', deckId: 'missing' }] }, issue: 'orphan-card' },
  ]

  it.each(invalid)('rejects the whole file for $name', ({ value, issue }) => {
    expect(parseBackup(JSON.stringify(value))).toEqual({ issue })
  })

  it('reports a file read failure without a library to apply', async () => {
    expect(await readBackup({ text: async () => { throw new Error('read failed') } })).toEqual({ issue: 'unreadable' })
  })
})

describe('Cloze backup relationships', () => {
  const source = { id: 'source', deckId: deck.id, text: '[[A]] [[B]]', cardIds: ['a', 'b'] }
  const a = { ...card, id: 'a', question: '[…] B', answer: '«A» B', clozeSourceId: source.id }
  const b = { ...card, id: 'b', question: 'A […]', answer: 'A «B»', clozeSourceId: source.id }
  const clozeLibrary = { ...portable, cards: [card, a, b], clozeSources: [source] }

  it('round-trips the metadata, review fields, and an ordinary card together', () => {
    const { library } = parseBackup(serializeBackup(clozeLibrary))
    expect(library).toEqual({ decks: [deck], cards: [card, a, b], clozeSources: [source] })
  })

  it.each([
    { name: 'missing source', value: { ...clozeLibrary, clozeSources: undefined } },
    { name: 'missing generated card', value: { ...clozeLibrary, cards: [card, a] } },
    { name: 'unmarked generated card', value: { ...clozeLibrary, cards: [card, a, { ...b, clozeSourceId: undefined }] } },
    { name: 'unreferenced generated card', value: { ...clozeLibrary, cards: [card, a, b, { ...a, id: 'stray' }] } },
    { name: 'duplicate blank mapping', value: { ...clozeLibrary, clozeSources: [{ ...source, cardIds: ['a', 'a'] }] } },
    { name: 'duplicate source id', value: { ...clozeLibrary, clozeSources: [source, source] } },
    { name: 'wrong generated text', value: { ...clozeLibrary, cards: [card, a, { ...b, question: '[…] A' }] } },
    { name: 'wrong deck', value: { ...clozeLibrary, clozeSources: [{ ...source, deckId: 'missing' }] } },
  ])('rejects the entire file for $name', ({ value }) => {
    expect(parseBackup(JSON.stringify(value))).toEqual({ issue: 'cloze' })
  })

  it('keeps ordinary cards during local recovery when the Cloze group is incomplete', () => {
    const raw = JSON.stringify({ ...clozeLibrary, cards: [card, a], settings: snapshot.settings })
    const result = loadSnapshot(() => ({
      getItem: () => raw,
      setItem: () => { throw new Error('Reading should not write') },
    }))
    expect(result.issue).toBe('partial')
    expect(result.snapshot.cards).toEqual([card])
    expect(result.snapshot.clozeSources).toEqual([])
  })
})
