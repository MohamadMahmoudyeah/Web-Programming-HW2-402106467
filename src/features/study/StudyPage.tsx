import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { Library } from '../../domain/library'
import type { Deck } from '../../domain/models'
import { getDueCards, getNextDueAt } from '../../domain/scheduling'
import { getCurrentStudyCard } from '../../domain/study'
import type { ActiveStudySession, StudyAction, StudyMode, StudyResult } from '../../domain/study'
import { MissingDeckPage } from '../decks/DeckPages'
import StudyClock from './StudyClock'
import type { TimedTurn } from './studyTimer'

type StudyPageProps = {
  library: Library
  activeSession?: ActiveStudySession
  result?: StudyResult
  onAction: (action: StudyAction) => string | undefined
  onClaim: (session: ActiveStudySession) => TimedTurn | undefined
  onExpire: (turn: TimedTurn, retry?: boolean) => string | undefined
}

const count = new Intl.NumberFormat('fa-IR').format
const percent = new Intl.NumberFormat('fa-IR', { style: 'percent', maximumFractionDigits: 1 }).format
const date = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short' }).format

function StudyStart({ deck, library, onStart }: { deck: Deck; library: Library; onStart: (mode: StudyMode) => void }) {
  const [now, setNow] = useState(Date.now)
  const due = getDueCards(library.cards, deck.id, now)
  const nextDueAt = getNextDueAt(library.cards, deck.id, now)

  if (due.length) {
    return (
      <>
        <p>کارت‌های آماده: {count(due.length)}</p>
        <div className="page-links">
          <button type="button" className="action-link" onClick={() => onStart('normal')}>شروع مطالعهٔ عادی</button>
          <button type="button" onClick={() => onStart('timed')}>شروع مطالعهٔ زمان‌دار</button>
        </div>
      </>
    )
  }

  if (nextDueAt === undefined) return <p>این مجموعه هنوز کارتی ندارد.</p>

  return (
    <>
      <p>کارتی برای مرور آماده نیست. نزدیک‌ترین موعد: <time dateTime={new Date(nextDueAt).toISOString()}>{date(nextDueAt)}</time></p>
      <button type="button" onClick={() => setNow(Date.now())}>بررسی دوبارهٔ کارت‌های آماده</button>
    </>
  )
}

function StudySummary({ result }: { result: StudyResult }) {
  const seconds = Math.floor(result.durationMs / 1_000)

  return (
    <section className="panel study-panel" aria-labelledby="study-result">
      <h2 id="study-result">نتیجهٔ جلسه</h2>
      <dl className="study-stats">
        <div><dt>درست</dt><dd>{count(result.correctCount)}</dd></div>
        <div><dt>غلط</dt><dd>{count(result.wrongCount)}</dd></div>
        {result.timeoutCount !== undefined && <div><dt>انقضا (از پاسخ‌های غلط)</dt><dd>{count(result.timeoutCount)}</dd></div>}
        <div><dt>درصد موفقیت</dt><dd>{percent(result.successRate / 100)}</dd></div>
        <div><dt>مدت جلسه</dt><dd>{count(Math.floor(seconds / 60))} دقیقه و {count(seconds % 60)} ثانیه</dd></div>
        <div><dt>تغییر جعبه</dt><dd>{count(result.changedBoxCount)}</dd></div>
      </dl>
    </section>
  )
}

function DeckStudy({ deck, library, activeSession, result, onAction, onClaim, onExpire }: StudyPageProps & { deck: Deck }) {
  const [error, setError] = useState<string>()
  const activeDeck = library.decks.find(({ id }) => id === activeSession?.deckId)
  const currentCard = activeSession && getCurrentStudyCard(activeSession, library.cards)

  function dispatch(action: StudyAction) {
    setError(onAction(action))
  }

  return (
    <>
      <h1>جلسهٔ مطالعه</h1>
      <p><bdi>{deck.name}</bdi></p>
      {activeSession && activeSession.deckId !== deck.id ? (
        <section className="panel study-panel">
          <h2>یک جلسهٔ فعال دارید</h2>
          <p>برای شروع جلسه‌ای تازه، ابتدا جلسهٔ مجموعهٔ <bdi>{activeDeck?.name}</bdi> را پایان دهید.</p>
          <Link className="action-link" to={`/decks/${encodeURIComponent(activeSession.deckId)}/study`}>
            ادامه یا پایان جلسهٔ فعال
          </Link>
        </section>
      ) : activeSession && currentCard ? (
        <section className="panel study-panel" aria-labelledby="current-question">
          <p aria-live="polite">کارت {count(activeSession.currentIndex + 1)} از {count(activeSession.cardIds.length)}؛ درست: {count(activeSession.correctCount)}؛ غلط: {count(activeSession.wrongCount)}</p>
          {activeSession.mode === 'timed' && (
            <StudyClock
              key={JSON.stringify([activeSession.startedAt, activeSession.currentIndex, currentCard.id])}
              session={activeSession}
              onClaim={onClaim}
              onExpire={onExpire}
              onError={setError}
            />
          )}
          <h2 id="current-question" className="card-text" dir="auto">{currentCard.question}</h2>
          {activeSession.phase === 'answer' && <p className="card-text" dir="auto">{currentCard.answer}</p>}
          <div className="page-links">
            {activeSession.phase === 'question' ? (
              <button type="button" className="action-link" onClick={() => dispatch({ type: 'reveal', session: activeSession })}>نمایش پاسخ</button>
            ) : (
              <>
                <button type="button" className="action-link" onClick={() => dispatch({ type: 'grade', session: activeSession, correct: true })}>بلد بودم</button>
                <button type="button" onClick={() => dispatch({ type: 'grade', session: activeSession, correct: false })}>بلد نبودم</button>
              </>
            )}
            <button type="button" onClick={() => dispatch({ type: 'finish', session: activeSession })}>پایان زودهنگام</button>
          </div>
        </section>
      ) : (
        <>
          {result?.deckId === deck.id && <StudySummary result={result} />}
          <section className="panel study-panel">
            <StudyStart
              deck={deck}
              library={library}
              onStart={(mode) => dispatch({ type: 'start', deckId: deck.id, mode })}
            />
          </section>
        </>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      <Link to=".." relative="path">بازگشت به کارت‌های مجموعه</Link>
    </>
  )
}

export default function StudyPage(props: StudyPageProps) {
  const { deckId } = useParams()
  const deck = props.library.decks.find(({ id }) => id === deckId)
  if (!deck) return <MissingDeckPage />

  return <DeckStudy key={deck.id} {...props} deck={deck} />
}
