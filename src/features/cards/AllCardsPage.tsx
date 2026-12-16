import { useState } from 'react'
import { searchCards } from '../../domain/cardSearch'
import type { DueFilter } from '../../domain/cardSearch'
import type { Library } from '../../domain/library'
import { CardList } from './CardViews'
import { useDueThrough } from './useDueThrough'

export default function AllCardsPage({
  library,
  onChange,
}: {
  library: Library
  onChange: (library: Library) => string | undefined
}) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<DueFilter>('all')
  const dueThrough = useDueThrough(library.cards)
  const cards = searchCards(library.cards, query, filter, dueThrough)

  return (
    <>
      <h1>همهٔ کارت‌ها</h1>
      <div className="work-area">
        <div className="panel editor-form" role="search" aria-label="کارت‌ها">
          <label>
            جست‌وجو در سؤال یا پاسخ
            <input type="search" dir="auto" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
          <label>
            وضعیت سررسید
            <select
              value={filter}
              onChange={(event) => {
                const value = event.target.value
                if (value === 'all' || value === 'due' || value === 'not-due') setFilter(value)
              }}
            >
              <option value="all">همه</option>
              <option value="due">سررسیدشده</option>
              <option value="not-due">سررسیدن‌شده</option>
            </select>
          </label>
          <div>
            <button type="button" disabled={!query} onClick={() => setQuery('')}>پاک کردن جست‌وجو</button>
          </div>
        </div>
        {library.cards.length === 0 ? (
          <p className="empty-state" role="status">هنوز کارتی وجود ندارد.</p>
        ) : cards.length === 0 ? (
          <p className="empty-state" role="status">با این جست‌وجو یا فیلتر نتیجه‌ای پیدا نشد.</p>
        ) : (
          <CardList cards={cards} library={library} onChange={onChange} showDeck />
        )}
      </div>
    </>
  )
}
