import { useState } from 'react'
import {
  HashRouter,
  Link,
  Navigate,
  NavLink,
  Outlet,
  Route,
  Routes,
  useParams,
} from 'react-router-dom'
import { loadSnapshot, saveSnapshot } from '../data/snapshot'
import type { LoadIssue, Snapshot } from '../data/snapshot'
import type { Library } from '../domain/library'
import { AllCardsPage, DeckCardsPage, DecksPage, MissingDeckPage } from '../features/decks/DeckPages'
import SettingsPage from '../features/settings/SettingsPage'

const storageMessages: Record<LoadIssue, string> = {
  'invalid-json': 'دادهٔ ذخیره‌شده ناقص یا خراب است. برنامه با فهرست خالی باز شد.',
  'unknown-version': 'نسخهٔ دادهٔ ذخیره‌شده پشتیبانی نمی‌شود. برنامه با فهرست خالی باز شد.',
  partial: 'بخشی از دادهٔ ذخیره‌شده نامعتبر بود. داده‌های سالم بازیابی شدند.',
  unavailable: 'خواندن داده‌های ذخیره‌شده ممکن نیست. پس از رفع مشکل دسترسی، صفحه را دوباره بارگذاری کنید.',
}

function Layout({ issue }: { issue?: LoadIssue }) {
  return (
    <>
      <header className="site-header">
        <div className="container header-content">
          <Link className="brand" to="/decks">جعبهٔ لایتنر</Link>
          <nav className="site-nav" aria-label="ناوبری اصلی">
            <NavLink to="/decks">مجموعه‌ها</NavLink>
            <NavLink to="/cards">همهٔ کارت‌ها</NavLink>
            <NavLink to="/settings">تنظیمات</NavLink>
          </nav>
        </div>
      </header>
      <main className="container main-content">
        {issue && (
          <aside className="panel storage-notice" role="alert">
            <p>{storageMessages[issue]}</p>
            {issue !== 'unavailable' && <p>ذخیرهٔ تغییر بعدی جایگزین دادهٔ قبلی خواهد شد.</p>}
          </aside>
        )}
        <Outlet />
      </main>
    </>
  )
}

function StudyPage({ decks }: Pick<Library, 'decks'>) {
  const { deckId } = useParams()
  if (!decks.some(({ id }) => id === deckId)) return <MissingDeckPage />

  return (
    <>
      <h1>جلسهٔ مطالعه</h1>
      <Link to=".." relative="path">بازگشت به کارت‌های مجموعه</Link>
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

export default function App() {
  const [{ snapshot, issue }, setState] = useState(loadSnapshot)

  function commitSnapshot(next: Snapshot): string | undefined {
    if (issue === 'unavailable') {
      return 'تغییر ذخیره نشد. پس از رفع مشکل دسترسی، صفحه را دوباره بارگذاری کنید.'
    }

    if (!saveSnapshot(next)) {
      return 'تغییر ذخیره نشد. داده‌های قبلی حفظ شدند. دوباره تلاش کنید.'
    }
    setState({ snapshot: next })
  }

  function commitLibrary({ decks, cards }: Library): string | undefined {
    return commitSnapshot({ ...snapshot, decks, cards })
  }

  return (
    <HashRouter>
      <Routes>
        <Route element={<Layout issue={issue} />}>
          <Route index element={<Navigate replace to="/decks" />} />
          <Route path="decks" element={<DecksPage library={snapshot} onChange={commitLibrary} />} />
          <Route path="decks/:deckId" element={<DeckCardsPage library={snapshot} onChange={commitLibrary} />} />
          <Route path="decks/:deckId/study" element={<StudyPage decks={snapshot.decks} />} />
          <Route path="cards" element={<AllCardsPage library={snapshot} onChange={commitLibrary} />} />
          <Route
            path="settings"
            element={
              <SettingsPage
                settings={snapshot.settings}
                onChange={(settings) => commitSnapshot({ ...snapshot, settings })}
              />
            }
          />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </HashRouter>
  )
}
