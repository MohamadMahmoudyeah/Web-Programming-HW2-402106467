import { describe, expect, it } from 'vitest'
import type { Card } from '../domain/models'
import { parseBackup, readBackup, serializeBackup } from './backup'
import type { BackupIssue } from './backup'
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
