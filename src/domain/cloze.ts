import type { CardFields, Library, LibraryCard, LibraryResult } from './library'

export type ClozeSource = {
  id: string
  deckId: string
  text: string
  cardIds: string[]
}

type ParsedCloze = { parts: string[]; blanks: string[] }
type ParseResult = { parsed: ParsedCloze; error?: never } | { parsed?: never; error: string }

export function parseCloze(text: string): ParseResult {
  const parts: string[] = []
  const blanks: string[] = []
  let cursor = 0
  let open: number | undefined

  for (const match of text.matchAll(/\[\[|\]\]|\[|\]/g)) {
    const [token] = match
    const { index } = match
    if (token === '[[' && open === undefined) {
      parts.push(text.slice(cursor, index))
      open = index + 2
    } else if (token === ']]' && open !== undefined) {
      const blank = text.slice(open, index)
      if (!blank.trim()) return { error: 'متن جای خالی را وارد کنید.' }
      blanks.push(blank)
      cursor = index + 2
      open = undefined
    } else {
      return { error: 'نشانه‌های جای خالی ناقص یا تودرتو هستند.' }
    }
  }

  if (open !== undefined) return { error: 'نشانه‌های جای خالی ناقص هستند.' }
  if (!blanks.length) return { error: 'دست‌کم یک جای خالی با [[متن]] وارد کنید.' }
  parts.push(text.slice(cursor))
  return { parsed: { parts, blanks } }
}

function renderCloze({ parts, blanks }: ParsedCloze, renderBlank: (blank: string, index: number) => string) {
  return blanks.map((blank, index) => parts[index] + renderBlank(blank, index)).join('') + parts[blanks.length]
}

export function clozeCardFields(parsed: ParsedCloze, target: number): CardFields {
  return {
    question: renderCloze(parsed, (blank, index) => index === target ? '[…]' : blank).trim(),
    answer: renderCloze(parsed, (blank, index) => index === target ? `«${blank.trim()}»` : blank).trim(),
  }
}

export function suggestClozeMapping(source: ClozeSource, blanks: readonly string[]) {
  const previous = parseCloze(source.text).parsed?.blanks.map((blank) => blank.trim()) ?? []
  const terms = blanks.map((blank) => blank.trim())
  const unique = terms.map((term) => {
    const index = previous.indexOf(term)
    if (index !== -1 && index === previous.lastIndexOf(term) && terms.indexOf(term) === terms.lastIndexOf(term)) {
      return source.cardIds[index]
    }
  })
  const unmatchedOld = source.cardIds.some((id) => !unique.includes(id))
  return unique.map((id) => id ?? (unmatchedOld ? undefined : null))
}

function replaceSource(library: Library, previous: ClozeSource | undefined, source: ClozeSource | undefined, cards: LibraryCard[]): Library {
  const replacements = new Map(cards.map((card) => [card.id, card]))
  const oldIds = new Set(previous?.cardIds)
  const updated = library.cards.flatMap((card) => {
    if (!oldIds.has(card.id)) return [card]
    const replacement = replacements.get(card.id)
    replacements.delete(card.id)
    return replacement ? [replacement] : []
  })
  const sources = (library.clozeSources ?? []).flatMap((entry) =>
    entry.id !== previous?.id ? [entry] : source ? [source] : [],
  )
  if (!previous && source) sources.push(source)
  return { ...library, cards: [...updated, ...replacements.values()], clozeSources: sources }
}

export function saveClozeSource(library: Library, input: {
  deckId: string
  sourceId?: string
  text: string
  mapping: readonly (string | null | undefined)[]
  now: number
  newId: () => string
}): LibraryResult {
  const { deckId, sourceId, text, mapping, now, newId } = input
  if (!library.decks.some((deck) => deck.id === deckId)) return { error: 'مجموعه پیدا نشد.' }
  const result = parseCloze(text)
  if (!result.parsed) return { error: result.error }

  const previous = library.clozeSources?.find((source) => source.id === sourceId && source.deckId === deckId)
  if (sourceId !== undefined && !previous) return { error: 'منبع Cloze پیدا نشد.' }
  if (mapping.length !== result.parsed.blanks.length || mapping.includes(undefined)) {
    return { error: 'برای هر جای خالی، کارت تازه یا کارت قبلی را مشخص کنید.' }
  }

  const id = previous?.id ?? newId()
  if (!id.trim() || (!previous && library.clozeSources?.some((source) => source.id === id))) {
    return { error: 'ساخت شناسهٔ یکتا برای منبع ممکن نشد.' }
  }
  const existing = new Map(library.cards.map((card) => [card.id, card]))
  const oldIds = new Set(previous?.cardIds)
  const used = new Set<string>()
  const cards: LibraryCard[] = []

  for (const [index, selected] of mapping.entries()) {
    const fields = clozeCardFields(result.parsed, index)
    const cardId = selected ?? newId()
    const oldCard = existing.get(cardId)
    if (!cardId.trim() || used.has(cardId)) return { error: 'هر کارت قبلی فقط به یک جای خالی نگاشت می‌شود.' }
    if (selected === null) {
      if (oldCard) return { error: 'ساخت شناسهٔ یکتا برای کارت ممکن نشد.' }
      cards.push({ id: cardId, deckId, ...fields, box: 1, dueAt: now, clozeSourceId: id })
    } else {
      if (!oldIds.has(cardId) || oldCard?.clozeSourceId !== id || oldCard.deckId !== deckId) {
        return { error: 'کارت انتخاب‌شده به این منبع تعلق ندارد.' }
      }
      cards.push({ ...oldCard, ...fields })
    }
    used.add(cardId)
  }

  return { library: replaceSource(library, previous, { id, deckId, text, cardIds: cards.map((card) => card.id) }, cards) }
}

export function deleteClozeCard(library: Library, sourceId: string, cardId: string): Library {
  const previous = library.clozeSources?.find((source) => source.id === sourceId)
  if (!previous || !previous.cardIds.includes(cardId)) return library

  const cardIds = previous.cardIds.filter((id) => id !== cardId)
  if (!cardIds.length) return replaceSource(library, previous, undefined, [])

  const parsed = parseCloze(previous.text).parsed
  if (!parsed) return library
  const text = renderCloze(parsed, (blank, index) => previous.cardIds[index] === cardId ? blank : `[[${blank}]]`)
  const updated = parseCloze(text).parsed
  if (!updated) return library

  const indexes = new Map(cardIds.map((id, index) => [id, index]))
  const cards = library.cards.flatMap((card) => {
    const index = indexes.get(card.id)
    return index === undefined ? [] : [{ ...card, ...clozeCardFields(updated, index) }]
  })
  return replaceSource(library, previous, { ...previous, text, cardIds }, cards)
}
