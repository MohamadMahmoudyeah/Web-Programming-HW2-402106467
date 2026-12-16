import {
  HashRouter,
  Link,
  Navigate,
  NavLink,
  Outlet,
  Route,
  Routes,
} from 'react-router-dom'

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

function DecksPage() {
  return (
    <>
      <h1>مجموعه‌ها</h1>
      <section className="panel" aria-labelledby="example-deck">
        <h2 id="example-deck">مجموعهٔ نمونه</h2>
        <Link className="action-link" to="/decks/example">دیدن کارت‌های مجموعه</Link>
      </section>
    </>
  )
}

function DeckCardsPage() {
  return (
    <>
      <h1>کارت‌های مجموعه</h1>
      <div className="page-links">
        <Link className="action-link" to="study">رفتن به جلسهٔ مطالعه</Link>
        <Link to="/decks">بازگشت به مجموعه‌ها</Link>
      </div>
    </>
  )
}

function StudyPage() {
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
  return (
    <HashRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Navigate replace to="/decks" />} />
          <Route path="decks" element={<DecksPage />} />
          <Route path="decks/:deckId" element={<DeckCardsPage />} />
          <Route path="decks/:deckId/study" element={<StudyPage />} />
          <Route path="cards" element={<h1>همهٔ کارت‌ها</h1>} />
          <Route path="settings" element={<h1>تنظیمات</h1>} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </HashRouter>
  )
}
