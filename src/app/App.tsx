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
import type { Library } from '../domain/library'
import { AllCardsPage, DeckCardsPage, DecksPage, MissingDeckPage } from '../features/decks/DeckPages'

function Layout() {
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
  const [library, setLibrary] = useState<Library>({ decks: [], cards: [] })

  return (
    <HashRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Navigate replace to="/decks" />} />
          <Route path="decks" element={<DecksPage library={library} onChange={setLibrary} />} />
          <Route path="decks/:deckId" element={<DeckCardsPage library={library} onChange={setLibrary} />} />
          <Route path="decks/:deckId/study" element={<StudyPage decks={library.decks} />} />
          <Route path="cards" element={<AllCardsPage library={library} onChange={setLibrary} />} />
          <Route path="settings" element={<h1>تنظیمات</h1>} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </HashRouter>
  )
}
