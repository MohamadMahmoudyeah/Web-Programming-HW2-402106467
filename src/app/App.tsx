import { useCallback, useRef, useState } from 'react'
import {
  HashRouter,
  Link,
  Navigate,
  NavLink,
  Outlet,
  Route,
  Routes,
  useNavigate,
} from 'react-router-dom'
import { loadSnapshot, saveSnapshot } from '../data/snapshot'
import type { LoadIssue, Snapshot } from '../data/snapshot'
import type { Library } from '../domain/library'
import { applyStudyAction, isDeadlineReached, isSameStudyTurn, reconcileStudy } from '../domain/study'
import type { ActiveStudySession, StudyAction, StudyResult } from '../domain/study'
import { applyStudyHistory, getStudyHistoryDirection, recordStudyGrade } from '../domain/studyHistory'
import type { StudyHistoryAction, StudyHistoryEntry } from '../domain/studyHistory'
import AllCardsPage from '../features/cards/AllCardsPage'
import { DeckCardsPage, DecksPage } from '../features/decks/DeckPages'
import QuizPage from '../features/quiz/QuizPage'
import SettingsPage from '../features/settings/SettingsPage'
import StudyPage from '../features/study/StudyPage'
import { createTimedTurn } from '../features/study/studyTimer'
import type { TimedTurn } from '../features/study/studyTimer'

const storageMessages: Record<LoadIssue, string> = {
  'invalid-json': 'دادهٔ ذخیره‌شده ناقص یا خراب است. برنامه با فهرست خالی باز شد.',
  'unknown-version': 'نسخهٔ دادهٔ ذخیره‌شده پشتیبانی نمی‌شود. برنامه با فهرست خالی باز شد.',
  partial: 'بخشی از دادهٔ ذخیره‌شده نامعتبر بود. داده‌های سالم بازیابی شدند.',
  unavailable: 'خواندن داده‌های ذخیره‌شده ممکن نیست. پس از رفع مشکل دسترسی، صفحه را دوباره بارگذاری کنید.',
}

function Layout({ issue, activeDeckId }: { issue?: LoadIssue; activeDeckId?: string }) {
  return (
    <>
      <a
        className="skip-link"
        href="#main-content"
        onClick={(event) => {
          event.preventDefault()
          document.getElementById('main-content')?.focus()
        }}
      >
        رفتن به محتوای اصلی
      </a>
      <header className="site-header">
        <div className="container header-content">
          <Link className="brand" to="/decks"><span className="brand-mark" aria-hidden="true" />جعبهٔ لایتنر</Link>
          <nav className="site-nav" aria-label="ناوبری اصلی">
            <NavLink to="/decks" end>مجموعه‌ها</NavLink>
            <NavLink to="/cards">همهٔ کارت‌ها</NavLink>
            <NavLink to="/settings">تنظیمات</NavLink>
            {activeDeckId && <NavLink to={`/decks/${encodeURIComponent(activeDeckId)}/study`}>ادامهٔ مطالعه</NavLink>}
          </nav>
        </div>
      </header>
      <main id="main-content" className="container main-content" tabIndex={-1}>
        {issue && (
          <aside className="storage-notice" role="alert">
            <p>{storageMessages[issue]}</p>
            {issue !== 'unavailable' && <p>ذخیرهٔ تغییر بعدی جایگزین دادهٔ قبلی خواهد شد.</p>}
          </aside>
        )}
        <Outlet />
      </main>
    </>
  )
}

function NotFoundPage() {
  return (
    <>
      <h1>صفحه پیدا نشد</h1>
      <Link to="/decks">بازگشت به مجموعه‌ها</Link>
    </>
  )
}

function AppRoutes() {
  const [state, setState] = useState<ReturnType<typeof loadSnapshot> & { history?: StudyHistoryEntry }>(loadSnapshot)
  const latestState = useRef(state)
  const timedTurn = useRef<TimedTurn | undefined>(undefined)
  const [result, setResult] = useState<StudyResult>()
  const navigate = useNavigate()
  const { snapshot, issue, history } = state

  const commitSnapshot = useCallback((next: Snapshot, entry = latestState.current.history): string | undefined => {
    if (latestState.current.issue === 'unavailable') {
      return 'تغییر ذخیره نشد. پس از رفع مشکل دسترسی، صفحه را دوباره بارگذاری کنید.'
    }

    if (!saveSnapshot(next)) {
      return 'تغییر ذخیره نشد. داده‌های قبلی حفظ شدند. دوباره تلاش کنید.'
    }
    if (!isSameStudyTurn(latestState.current.snapshot.activeSession, next.activeSession)) {
      timedTurn.current = undefined
    }
    const saved = {
      snapshot: next,
      history: getStudyHistoryDirection(next.activeSession, next.cards, entry) ? entry : undefined,
    }
    latestState.current = saved
    setState(saved)
  }, [])

  function commitLibrary(library: Library): string | undefined {
    const current = latestState.current.snapshot
    if (current.decks !== snapshot.decks || current.cards !== snapshot.cards || current.clozeSources !== snapshot.clozeSources) {
      return 'داده‌ها تغییر کرده‌اند. دوباره تلاش کنید.'
    }

    const { decks, cards, clozeSources } = library
    const { activeSession, result: completed } = reconcileStudy(library, current.activeSession, Date.now(), current.cards)
    const error = commitSnapshot({ ...current, decks, cards, clozeSources, activeSession })
    if (error) return error

    if (completed) {
      setResult(completed)
      navigate(`/decks/${encodeURIComponent(completed.deckId)}/study`)
    } else if (result && !library.decks.some(({ id }) => id === result.deckId)) {
      setResult(undefined)
    }
  }

  function replaceLibrary({ decks, cards, clozeSources }: Library): string | undefined {
    const error = commitSnapshot({ ...latestState.current.snapshot, decks, cards, clozeSources, activeSession: undefined })
    if (!error) setResult(undefined)
    return error
  }

  const onStudyAction = useCallback((action: StudyAction | StudyHistoryAction): string | undefined => {
    const { snapshot: current, history: entry } = latestState.current
    if (action.type !== 'start' && action.session !== current.activeSession) return

    const now = Date.now()
    if (action.type === 'undo' || action.type === 'redo') {
      const update = applyStudyHistory(current.activeSession, current.cards, entry, action, now)
      if (!update) return

      const { cards, activeSession, result: completed, history: updatedHistory } = update
      const error = commitSnapshot({ ...current, cards, activeSession }, updatedHistory)
      if (!error && completed) setResult(completed)
      return error
    }

    const turn = timedTurn.current
    const expired = turn !== undefined && isDeadlineReached(turn.deadline, now)
    if (expired && turn.failedTimeout) return turn.failedTimeout

    const update = applyStudyAction(current, current.activeSession, current.settings.intervalUnit, action, now, turn?.deadline)
    if (!update) return

    const { cards, activeSession, result: completed } = update
    const nextEntry = action.type === 'grade' && current.activeSession && activeSession
      ? recordStudyGrade(current.activeSession, current.cards, cards, action.correct)
      : undefined
    const error = commitSnapshot({ ...current, cards, activeSession }, nextEntry)
    if (error) {
      if (expired) turn.failedTimeout = error
      return error
    }

    if (completed || action.type === 'start') setResult(completed)
  }, [commitSnapshot])

  const claimTimedTurn = useCallback((session: ActiveStudySession) => {
    const current = latestState.current.snapshot.activeSession
    if (current?.mode !== 'timed' || !isSameStudyTurn(session, current)) return

    timedTurn.current ??= createTimedTurn(Date.now())
    return timedTurn.current
  }, [])

  const expireTimedTurn = useCallback((turn: TimedTurn, retry = false) => {
    const session = latestState.current.snapshot.activeSession
    if (session?.mode !== 'timed' || timedTurn.current !== turn) return

    if (retry) delete turn.failedTimeout
    return onStudyAction({ type: 'timeout', session })
  }, [onStudyAction])

  return (
    <Routes>
      <Route element={<Layout issue={issue} activeDeckId={snapshot.activeSession?.deckId} />}>
        <Route index element={<Navigate replace to="/decks" />} />
        <Route path="decks" element={<DecksPage library={snapshot} onChange={commitLibrary} />} />
        <Route path="decks/:deckId" element={<DeckCardsPage library={snapshot} onChange={commitLibrary} />} />
        <Route path="decks/:deckId/quiz" element={<QuizPage library={snapshot} />} />
        <Route
          path="decks/:deckId/study"
          element={
            <StudyPage
              library={snapshot}
              activeSession={snapshot.activeSession}
              result={result}
              historyDirection={getStudyHistoryDirection(snapshot.activeSession, snapshot.cards, history)}
              onAction={onStudyAction}
              onClaim={claimTimedTurn}
              onExpire={expireTimedTurn}
            />
          }
        />
        <Route path="cards" element={<AllCardsPage library={snapshot} onChange={commitLibrary} />} />
        <Route
          path="settings"
          element={
            <SettingsPage
              settings={snapshot.settings}
              onChange={(settings) => commitSnapshot({ ...latestState.current.snapshot, settings })}
              library={snapshot}
              hasActiveSession={snapshot.activeSession !== undefined}
              onReplace={replaceLibrary}
            />
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  return (
    <HashRouter>
      <AppRoutes />
    </HashRouter>
  )
}
