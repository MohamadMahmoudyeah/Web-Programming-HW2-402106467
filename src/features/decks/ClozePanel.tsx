import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { parseCloze, saveClozeSource, suggestClozeMapping } from '../../domain/cloze'
import type { ClozeSource } from '../../domain/cloze'
import type { Library } from '../../domain/library'

type ChangeLibrary = (library: Library) => string | undefined
const count = new Intl.NumberFormat('fa-IR').format
const formatDue = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'short', timeStyle: 'short' }).format

function ClozeEditor({ deckId, source, library, onChange, close }: {
  deckId: string
  source?: ClozeSource
  library: Library
  onChange: ChangeLibrary
  close: () => void
}) {
  const [text, setText] = useState(source?.text ?? '')
  const [preview, setPreview] = useState<{ blanks: string[]; parts: string[]; mapping: (string | null | undefined)[] }>()
  const [error, setError] = useState<string>()
  const helpId = useId()
  const errorId = useId()
  const oldParsed = source && parseCloze(source.text).parsed

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const parsed = parseCloze(text)
    if (!parsed.parsed) {
      setError(parsed.error)
      return
    }

    const { blanks, parts } = parsed.parsed
    if (source && !preview) {
      setPreview({ blanks, parts, mapping: suggestClozeMapping(source, blanks) })
      setError(undefined)
      return
    }

    const result = saveClozeSource(library, {
      deckId,
      sourceId: source?.id,
      text,
      mapping: preview?.mapping ?? blanks.map(() => null),
      now: Date.now(),
      newId: () => crypto.randomUUID(),
    })
    const message = result.library ? onChange(result.library) : result.error
    setError(message)
    if (!message) close()
  }

  return (
    <form className="editor-form" onSubmit={submit}>
      <label>
        متن منبع Cloze
        <textarea
          dir="auto"
          rows={4}
          value={text}
          aria-describedby={error ? `${helpId} ${errorId}` : helpId}
          onChange={(event) => {
            setText(event.target.value)
            setPreview(undefined)
            setError(undefined)
          }}
        />
      </label>
      <small id={helpId}>برای نمونه: <code dir="ltr">[[TCP]]</code>. هر جای خالی یک کارت می‌سازد.</small>
      {preview && source && (
        <fieldset className="cloze-mapping editor-form">
          <legend>نگاشت جای خالی‌ها</legend>
          <small>برای حفظ جعبه و موعد، کارت قبلی را انتخاب کنید. کارت‌های قبلیِ انتخاب‌نشده حذف می‌شوند.</small>
          <div>
            <h3>متن قبلی</h3>
            <p className="card-text" dir="auto">{source.text}</p>
          </div>
          {preview.blanks.map((blank, index) => {
            const selected = preview.mapping[index]
            return (
              <label key={index}>
                <span>جای خالی {count(index + 1)}: <bdi>{blank}</bdi></span>
                <small dir="auto">{preview.parts[index].slice(-28)}<bdi>«{blank}»</bdi>{preview.parts[index + 1].slice(0, 28)}</small>
                <select
                  aria-label={`نگاشت جای خالی ${count(index + 1)}`}
                  value={selected === undefined ? '' : selected === null ? 'new' : `card:${selected}`}
                  onChange={(event) => {
                    const value = event.target.value
                    const id = value === '' ? undefined : value === 'new' ? null : value.slice(5)
                    setPreview({ ...preview, mapping: preview.mapping.map((entry, position) => position === index ? id : entry) })
                    setError(undefined)
                  }}
                >
                  <option value="">نگاشت را انتخاب کنید</option>
                  <option value="new">کارت تازه</option>
                  {source.cardIds.map((id, oldIndex) => {
                    const card = library.cards.find((entry) => entry.id === id)
                    const oldBlank = oldParsed?.blanks[oldIndex] ?? ''
                    return (
                      <option key={id} value={`card:${id}`}>
                        جای خالی قبلی {count(oldIndex + 1)} · {oldBlank}
                        {card && ` · جعبهٔ ${count(card.box)} · موعد ${formatDue(card.dueAt)}`}
                      </option>
                    )
                  })}
                </select>
              </label>
            )
          })}
        </fieldset>
      )}
      {error && <p id={errorId} role="alert" className="form-error">{error}</p>}
      <div className="page-links">
        <button type="submit" className="action-link">
          {source ? preview ? 'ذخیرهٔ منبع' : 'بررسی نگاشت' : 'ساخت کارت‌های Cloze'}
        </button>
        <button type="button" onClick={close}>لغو</button>
      </div>
    </form>
  )
}

export default function ClozePanel({ deckId, library, onChange }: {
  deckId: string
  library: Library
  onChange: ChangeLibrary
}) {
  const [editing, setEditing] = useState<string | null>()
  const sources = library.clozeSources?.filter((source) => source.deckId === deckId) ?? []
  const source = sources.find((entry) => entry.id === editing)

  return (
    <section className="panel stack" aria-labelledby="cloze-title">
      <h2 id="cloze-title">منابع Cloze</h2>
      {(editing === null || source) ? (
        <ClozeEditor
          key={source ? `source:${source.id}` : 'new'}
          deckId={deckId}
          source={source}
          library={library}
          onChange={onChange}
          close={() => setEditing(undefined)}
        />
      ) : (
        <>
          <div><button type="button" onClick={() => setEditing(null)}>منبع Cloze جدید</button></div>
          {sources.length > 0 && (
            <ul className="record-list">
              {sources.map((entry) => (
                <li key={entry.id} className="cloze-source">
                  <p className="card-text" dir="auto">{entry.text}</p>
                  <div><button type="button" onClick={() => setEditing(entry.id)}>ویرایش منبع Cloze</button></div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )
}
