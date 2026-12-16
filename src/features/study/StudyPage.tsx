import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { Library } from '../../domain/library'
import type { Deck } from '../../domain/models'
import { getDueCards, getNextDueAt } from '../../domain/scheduling'
import { getCurrentStudyCard } from '../../domain/study'
import type { ActiveStudySession, StudyAction, StudyMode, StudyResult } from '../../domain/study'
import type { StudyHistoryAction } from '../../domain/studyHistory'
import { MissingDeckPage } from '../decks/DeckPages'
import StudyClock from './StudyClock'
import type { TimedTurn } from './studyTimer'

type StudyPageProps = {
  library: Library
  activeSession?: ActiveStudySession
  result?: StudyResult
  historyDirection?: StudyHistoryAction['type']
  onAction: (action: StudyAction | StudyHistoryAction) => string | undefined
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

  if (nextDueAt === undefined) return <p role="status">این مجموعه هنوز کارتی ندارد.</p>

  return (
    <>
      <p role="status">کارتی برای مرور آماده نیست. نزدیک‌ترین موعد: <time dateTime={new Date(nextDueAt).toISOString()}>{date(nextDueAt)}</time></p>
      <button type="button" onClick={() => setNow(Date.now())}>بررسی دوبارهٔ کارت‌های آماده</button>
    </>
  )
}

function StudySummary({ result, headingRef }: { result: StudyResult; headingRef: RefObject<HTMLHeadingElement | null> }) {
  const seconds = Math.floor(result.durationMs / 1_000)

  return (
    <section className="panel" aria-labelledby="study-result">
      <h2 ref={headingRef} id="study-result" tabIndex={-1}>نتیجهٔ جلسه</h2>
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

function DeckStudy({ deck, library, activeSession, result, historyDirection, onAction, onClaim, onExpire }: StudyPageProps & { deck: Deck }) {
  const [error, setError] = useState<string>()
  const questionHeading = useRef<HTMLHeadingElement>(null)
  const answerHeading = useRef<HTMLHeadingElement>(null)
  const resultHeading = useRef<HTMLHeadingElement>(null)
  const activeDeck = library.decks.find(({ id }) => id === activeSession?.deckId)
  const currentCard = activeSession && getCurrentStudyCard(activeSession, library.cards)
  const phase = activeSession?.deckId === deck.id ? activeSession.phase : undefined
  const cardId = currentCard?.id
  const answeredCount = activeSession ? activeSession.correctCount + activeSession.wrongCount : 0
  const showResult = !activeSession && result?.deckId === deck.id

  useEffect(() => {
    if (phase === 'question') questionHeading.current?.focus()
    if (phase === 'answer') answerHeading.current?.focus()
    if (showResult) resultHeading.current?.focus()
  }, [cardId, phase, showResult])

  function dispatch(action: StudyAction | StudyHistoryAction) {
    setError(onAction(action))
  }

  return (
    <div className="study-shell">
      <header className="study-header">
        <h1>جلسهٔ مطالعه</h1>
        <p><bdi>{deck.name}</bdi></p>
      </header>
      {activeSession && activeSession.deckId !== deck.id ? (
        <section className="panel stack">
          <h2>یک جلسهٔ فعال دارید</h2>
          <p>برای شروع جلسه‌ای تازه، ابتدا جلسهٔ مجموعهٔ <bdi>{activeDeck?.name}</bdi> را پایان دهید.</p>
          <Link className="action-link" to={`/decks/${encodeURIComponent(activeSession.deckId)}/study`}>
            ادامه یا پایان جلسهٔ فعال
          </Link>
        </section>
      ) : activeSession && currentCard ? (
        <>
          <div className="study-meta">
            <p className="study-progress" aria-live="polite" aria-atomic="true">
              <strong>کارت {count(answeredCount + 1)} از {count(answeredCount + activeSession.cardIds.length - activeSession.currentIndex)}</strong>
              <span>درست: {count(activeSession.correctCount)}</span>
              <span>غلط: {count(activeSession.wrongCount)}</span>
              <span>تغییر جعبه: {count(activeSession.changedBoxCount)}</span>
            </p>
            {activeSession.mode === 'timed' && (
              <StudyClock
                key={JSON.stringify([activeSession.startedAt, currentCard.id])}
                session={activeSession}
                onClaim={onClaim}
                onExpire={onExpire}
                onError={setError}
              />
            )}
          </div>
          <section className="panel study-card" aria-labelledby="current-question">
            <div>
              <p className="study-label">سؤال</p>
              <h2 ref={questionHeading} id="current-question" className="card-text question-text" dir="auto" tabIndex={-1}>{currentCard.question}</h2>
            </div>
            {activeSession.phase === 'answer' && (
              <div className="study-answer">
                <h3 ref={answerHeading} tabIndex={-1}>پاسخ</h3>
                <p className="card-text" dir="auto">{currentCard.answer}</p>
              </div>
            )}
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
              <div className="page-links" role="group" aria-label="تاریخچهٔ پاسخ">
                <button
                  type="button"
                  disabled={activeSession.mode === 'timed' || historyDirection !== 'undo'}
                  onClick={() => dispatch({ type: 'undo', session: activeSession })}
                >
                  واگرد پاسخ
                </button>
                <button
                  type="button"
                  disabled={activeSession.mode === 'timed' || historyDirection !== 'redo'}
                  onClick={() => dispatch({ type: 'redo', session: activeSession })}
                >
                  بازاجرای پاسخ
                </button>
              </div>
            </div>
            {error && <p className="form-error" role="alert">{error}</p>}
          </section>
        </>
      ) : (
        <>
          {showResult && <StudySummary result={result} headingRef={resultHeading} />}
          <section className="panel stack">
            <StudyStart
              deck={deck}
              library={library}
              onStart={(mode) => dispatch({ type: 'start', deckId: deck.id, mode })}
            />
            {error && <p className="form-error" role="alert">{error}</p>}
          </section>
        </>
      )}
      <div><Link className="text-action" to=".." relative="path">بازگشت به کارت‌های مجموعه</Link></div>
    </div>
  )
}

export default function StudyPage(props: StudyPageProps) {
  const { deckId } = useParams()
  const deck = props.library.decks.find(({ id }) => id === deckId)
  if (!deck) return <MissingDeckPage />

  return <DeckStudy key={deck.id} {...props} deck={deck} />
}
