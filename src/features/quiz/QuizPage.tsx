import { useEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { Library } from '../../domain/library'
import type { Deck } from '../../domain/models'
import { advanceQuiz, createQuiz, recordQuizAnswer, summarizeQuiz } from '../../domain/quiz'
import type { QuizSession } from '../../domain/quiz'
import { MissingDeckPage } from '../decks/DeckPages'

const count = new Intl.NumberFormat('fa-IR').format

function QuizQuestion({ card, answer, last, onSubmit, onNext }: {
  card: QuizSession['cards'][number]
  answer?: QuizSession['answers'][number]
  last: boolean
  onSubmit: (text: string) => void
  onNext: () => void
}) {
  const [text, setText] = useState('')
  const input = useRef<HTMLTextAreaElement>(null)
  const feedback = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (answer) feedback.current?.focus()
    else input.current?.focus()
  }, [answer])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSubmit(text)
  }

  function handleEnter(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return

    event.preventDefault()
    event.currentTarget.form?.requestSubmit()
  }

  return (
    <section className="panel study-card" aria-labelledby="quiz-question">
      <div>
        <p className="study-label">سؤال</p>
        <h2 id="quiz-question" className="card-text question-text" dir="auto">{card.question}</h2>
      </div>
      {answer ? (
        <>
          <div className="study-answer">
            <h3 ref={feedback} tabIndex={-1}>{answer.correct ? 'پاسخ درست بود.' : 'پاسخ غلط بود.'}</h3>
            <p className="study-label">پاسخ صحیح</p>
            <p className="card-text" dir="auto">{card.correctAnswer}</p>
          </div>
          <div className="page-links">
            <button type="button" className="action-link" onClick={onNext}>
              {last ? 'مشاهدهٔ نتیجه' : 'کارت بعد'}
            </button>
          </div>
        </>
      ) : (
        <form className="editor-form" onSubmit={submit}>
          <label>
            پاسخ شما
            <textarea ref={input} dir="auto" rows={3} value={text} onChange={(event) => setText(event.target.value)} onKeyDown={handleEnter} aria-describedby="quiz-keys" />
          </label>
          <small id="quiz-keys"><kbd>Enter</kbd> برای ثبت و <kbd>Shift+Enter</kbd> برای سطر تازه</small>
          <div className="page-links"><button type="submit" className="action-link">ثبت پاسخ</button></div>
        </form>
      )}
    </section>
  )
}

function QuizResult({ session }: { session: QuizSession }) {
  const heading = useRef<HTMLHeadingElement>(null)
  const { correct, incorrect, mistakes } = summarizeQuiz(session)

  useEffect(() => {
    heading.current?.focus()
  }, [])

  return (
    <section className="stack" aria-labelledby="quiz-result">
      <div className="panel">
        <h2 id="quiz-result" ref={heading} tabIndex={-1}>نتیجهٔ آزمون</h2>
        <dl className="study-stats">
          <div><dt>درست</dt><dd>{count(correct)}</dd></div>
          <div><dt>غلط</dt><dd>{count(incorrect)}</dd></div>
        </dl>
      </div>
      {mistakes.length > 0 && (
        <section className="stack" aria-labelledby="quiz-mistakes">
          <h3 id="quiz-mistakes">پاسخ‌های غلط</h3>
          <ul className="record-list">
            {mistakes.map(({ card, userAnswer }) => (
              <li key={card.id} className="panel record-panel">
                <div><h3>سؤال</h3><p className="card-text" dir="auto">{card.question}</p></div>
                <div><h3>پاسخ شما</h3><p className="card-text" dir="auto">{userAnswer.trim() ? userAnswer : 'پاسخی وارد نشد.'}</p></div>
                <div><h3>پاسخ صحیح</h3><p className="card-text" dir="auto">{card.correctAnswer}</p></div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  )
}

function DeckQuiz({ deck, library }: { deck: Deck; library: Library }) {
  const [session, setSession] = useState(() => createQuiz(library, deck.id))
  const card = session?.cards[session.currentIndex]

  return (
    <div className="study-shell">
      <header className="study-header">
        <h1>آزمون نوشتاری</h1>
        <p><bdi>{deck.name}</bdi></p>
      </header>
      {!session ? (
        <p className="form-error" role="alert">آماده‌سازی کارت‌های Cloze برای این آزمون ممکن نشد.</p>
      ) : !session.cards.length ? (
        <p className="empty-state" role="status">این مجموعه هنوز کارتی برای آزمون ندارد.</p>
      ) : card ? (
        <>
          <p className="study-progress">کارت {count(session.currentIndex + 1)} از {count(session.cards.length)}</p>
          <QuizQuestion
            key={card.id}
            card={card}
            answer={session.answers[session.currentIndex]}
            last={session.currentIndex + 1 === session.cards.length}
            onSubmit={(text) => setSession((current) => current && recordQuizAnswer(current, card.id, text))}
            onNext={() => setSession((current) => current && advanceQuiz(current, card.id))}
          />
        </>
      ) : <QuizResult session={session} />}
      <div><Link className="text-action" to=".." relative="path">بازگشت به کارت‌های مجموعه</Link></div>
    </div>
  )
}

export default function QuizPage({ library }: { library: Library }) {
  const { deckId } = useParams()
  const deck = library.decks.find(({ id }) => id === deckId)
  if (!deck) return <MissingDeckPage />

  return <DeckQuiz key={deck.id} deck={deck} library={library} />
}
