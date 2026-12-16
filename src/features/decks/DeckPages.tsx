import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { countDeckCards, createCard, createDeck, deleteDeck, renameDeck } from '../../domain/library'
import type { Library } from '../../domain/library'
import type { Deck } from '../../domain/models'
import { CardForm, CardList } from '../cards/CardViews'
import ClozePanel from './ClozePanel'

type LibraryPageProps = {
  library: Library
  onChange: (library: Library) => string | undefined
}

const formatCount = new Intl.NumberFormat('fa-IR')

function DeckForm({
  initial = '',
  submitLabel,
  onSave,
  onCancel,
}: {
  initial?: string
  submitLabel: string
  onSave: (name: string) => string | undefined
  onCancel?: () => void
}) {
  const [name, setName] = useState(initial)
  const [error, setError] = useState<string>()
  const errorId = useId()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const message = onSave(name)
    setError(message)
    if (!message) setName('')
  }

  return (
    <form className="editor-form" onSubmit={submit}>
      <label>
        نام مجموعه
        <input dir="auto" value={name} aria-describedby={error ? errorId : undefined} onChange={(event) => setName(event.target.value)} />
      </label>
      {error && <p id={errorId} className="form-error" role="alert">{error}</p>}
      <div className="page-links">
        <button type="submit" className="action-link">{submitLabel}</button>
        {onCancel && <button type="button" onClick={onCancel}>لغو</button>}
      </div>
    </form>
  )
}

export function DecksPage({ library, onChange }: LibraryPageProps) {
  const [now] = useState(Date.now)

  return (
    <>
      <h1>مجموعه‌ها</h1>
      <div className="work-area">
        <section className="panel" aria-labelledby="new-deck">
          <h2 id="new-deck">مجموعهٔ جدید</h2>
          <DeckForm
            submitLabel="ساخت مجموعه"
            onSave={(name) => {
              const result = createDeck(library, crypto.randomUUID(), name)
              return result.library ? onChange(result.library) : result.error
            }}
          />
        </section>
        {library.decks.length === 0 ? (
          <p className="empty-state" role="status">هنوز مجموعه‌ای نساخته‌اید.</p>
        ) : (
          <ul className="record-list">
            {library.decks.map((deck) => {
              const { total, due } = countDeckCards(library.cards, deck.id, now)
              return (
                <li className="panel record-panel" key={deck.id}>
                  <h2><Link to={`/decks/${encodeURIComponent(deck.id)}`}><bdi>{deck.name}</bdi></Link></h2>
                  <p className="helper-text">کل کارت‌ها: {formatCount.format(total)} · سررسیدشده: {formatCount.format(due)}</p>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </>
  )
}

export function MissingDeckPage() {
  return (
    <>
      <h1>مجموعه پیدا نشد</h1>
      <Link className="text-action" to="/decks">بازگشت به مجموعه‌ها</Link>
    </>
  )
}

function DeckDetail({ deck, library, onChange }: LibraryPageProps & { deck: Deck }) {
  const [editing, setEditing] = useState(false)
  const [deleteError, setDeleteError] = useState<string>()
  const navigate = useNavigate()
  const cards = library.cards.filter((card) => card.deckId === deck.id)

  function removeDeck() {
    if (window.confirm(`مجموعهٔ «${deck.name}» و همهٔ کارت‌هایش حذف شوند؟`)) {
      const error = onChange(deleteDeck(library, deck.id))
      setDeleteError(error)
      if (error) return
      navigate('/decks', { replace: true })
    }
  }

  return (
    <>
      <h1><bdi>{deck.name}</bdi></h1>
      <div className="stack">
        <div className="page-links">
          <Link className="action-link" to="study">رفتن به جلسهٔ مطالعه</Link>
          <Link className="text-action" to="quiz">شروع آزمون نوشتاری</Link>
          <Link className="text-action" to="/decks">بازگشت به مجموعه‌ها</Link>
          {!editing && <button type="button" onClick={() => setEditing(true)}>تغییر نام مجموعه</button>}
          <button type="button" className="danger-button" onClick={removeDeck}>حذف مجموعه</button>
        </div>
        {deleteError && <p className="form-error" role="alert">{deleteError}</p>}
        <div className="work-area">
          <div className="stack">
            {editing && (
              <section className="panel" aria-labelledby="rename-deck">
                <h2 id="rename-deck">تغییر نام مجموعه</h2>
                <DeckForm
                  initial={deck.name}
                  submitLabel="ذخیرهٔ نام"
                  onCancel={() => setEditing(false)}
                  onSave={(name) => {
                    const result = renameDeck(library, deck.id, name)
                    if (!result.library) return result.error

                    const error = onChange(result.library)
                    if (!error) setEditing(false)
                    return error
                  }}
                />
              </section>
            )}
            <section className="panel" aria-labelledby="new-card">
              <h2 id="new-card">کارت جدید</h2>
              <CardForm
                submitLabel="افزودن کارت"
                onSave={(fields) => {
                  const result = createCard(library, { ...fields, id: crypto.randomUUID(), deckId: deck.id }, Date.now())
                  return result.library ? onChange(result.library) : result.error
                }}
              />
            </section>
            <ClozePanel deckId={deck.id} library={library} onChange={onChange} />
          </div>
          <section className="stack" aria-labelledby="deck-cards">
            <h2 id="deck-cards">کارت‌های مجموعه</h2>
            {cards.length
              ? <CardList cards={cards} library={library} onChange={onChange} />
              : <p className="empty-state" role="status">این مجموعه هنوز کارتی ندارد.</p>}
          </section>
        </div>
      </div>
    </>
  )
}

export function DeckCardsPage({ library, onChange }: LibraryPageProps) {
  const { deckId } = useParams()
  const deck = library.decks.find(({ id }) => id === deckId)
  if (!deck) return <MissingDeckPage />

  return <DeckDetail key={deck.id} deck={deck} library={library} onChange={onChange} />
}
