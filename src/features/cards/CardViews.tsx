import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { deleteCard, editCard } from '../../domain/library'
import type { CardFields, Library, LibraryCard } from '../../domain/library'

export function CardForm({
  initial = { question: '', answer: '' },
  submitLabel,
  onSave,
  onCancel,
}: {
  initial?: CardFields
  submitLabel: string
  onSave: (fields: CardFields) => string | undefined
  onCancel?: () => void
}) {
  const [question, setQuestion] = useState(initial.question)
  const [answer, setAnswer] = useState(initial.answer)
  const [error, setError] = useState<string>()
  const errorId = useId()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const message = onSave({ question, answer })
    setError(message)
    if (!message && !onCancel) {
      setQuestion('')
      setAnswer('')
    }
  }

  return (
    <form className="editor-form" onSubmit={submit}>
      <label>
        سؤال
        <textarea
          dir="auto"
          rows={2}
          value={question}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => setQuestion(event.target.value)}
        />
      </label>
      <label>
        پاسخ
        <textarea
          dir="auto"
          rows={2}
          value={answer}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => setAnswer(event.target.value)}
        />
      </label>
      {error && <p id={errorId} className="form-error" role="alert">{error}</p>}
      <div className="page-links">
        <button type="submit" className="action-link">{submitLabel}</button>
        {onCancel && <button type="button" onClick={onCancel}>لغو</button>}
      </div>
    </form>
  )
}

function CardItem({
  card,
  deckName,
  onEdit,
  onDelete,
}: {
  card: LibraryCard
  deckName?: string
  onEdit: (fields: CardFields) => string | undefined
  onDelete: () => string | undefined
}) {
  const [editing, setEditing] = useState(false)
  const [deleteError, setDeleteError] = useState<string>()

  if (editing) {
    return (
      <CardForm
        initial={card}
        submitLabel="ذخیرهٔ کارت"
        onCancel={() => setEditing(false)}
        onSave={(fields) => {
          const error = onEdit(fields)
          if (!error) setEditing(false)
          return error
        }}
      />
    )
  }

  return (
    <>
      <h3 className="card-text" dir="auto">{card.question}</h3>
      <p className="card-text" dir="auto">{card.answer}</p>
      {card.clozeSourceId && <small>کارت Cloze</small>}
      {deckName && <p><Link className="text-action" to={`/decks/${encodeURIComponent(card.deckId)}`}><bdi>{deckName}</bdi></Link></p>}
      <div className="page-links">
        {!card.clozeSourceId && <button type="button" onClick={() => setEditing(true)}>ویرایش کارت</button>}
        <button type="button" className="danger-button" onClick={() => setDeleteError(onDelete())}>حذف کارت</button>
      </div>
      {deleteError && <p className="form-error" role="alert">{deleteError}</p>}
    </>
  )
}

export function CardList({
  cards,
  library,
  onChange,
  showDeck = false,
}: {
  cards: LibraryCard[]
  library: Library
  onChange: (library: Library) => string | undefined
  showDeck?: boolean
}) {
  return (
    <ul className="record-list">
      {cards.map((card) => (
        <li className="panel record-panel" key={card.id}>
          <CardItem
            card={card}
            deckName={showDeck ? library.decks.find((deck) => deck.id === card.deckId)?.name : undefined}
            onEdit={(fields) => {
              const result = editCard(library, card.id, fields)
              return result.library ? onChange(result.library) : result.error
            }}
            onDelete={() => onChange(deleteCard(library, card.id))}
          />
        </li>
      ))}
    </ul>
  )
}
