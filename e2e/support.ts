import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { loadSnapshot } from '../src/data/snapshot'
import type { Snapshot } from '../src/data/snapshot'
import type { Card } from '../src/domain/models'

export const epoch = Date.UTC(2026, 11, 15, 12)
export const storageKey = 'leitner:v1'

export function card(id: string, question: string, fields: Partial<Card> = {}): Card {
  return { id, deckId: 'lab', question, answer: `Answer for ${question}`, box: 1, dueAt: epoch - 1_000, ...fields }
}

export function library(cards: Snapshot['cards'] = [], overrides: Partial<Snapshot> = {}): Snapshot {
  return {
    schemaVersion: 1,
    decks: [{ id: 'lab', name: 'شبکه' }],
    settings: { intervalUnit: 'minutes' },
    cards,
    ...overrides,
  }
}

export async function rawStorage(page: Page): Promise<string | null> {
  return page.evaluate((key) => localStorage.getItem(key), storageKey)
}

export async function data(page: Page): Promise<Snapshot> {
  const raw = await rawStorage(page)
  const loaded = loadSnapshot(() => ({
    getItem: () => raw,
    setItem: () => { throw new Error('This assertion must only read storage') },
  }))
  if (loaded.issue) throw new Error(`Unexpected stored data issue: ${loaded.issue}`)
  return loaded.snapshot
}

export async function writeRaw(page: Page, raw: string): Promise<void> {
  await page.evaluate(({ key, raw }) => localStorage.setItem(key, raw), { key: storageKey, raw })
}

export async function seed(page: Page, snapshot: Snapshot): Promise<void> {
  await page.goto('/#/decks')
  await writeRaw(page, JSON.stringify(snapshot))
  await page.reload()
}

export async function addDeck(page: Page, name: string): Promise<void> {
  await page.getByLabel('نام مجموعه', { exact: true }).fill(name)
  await page.getByRole('button', { name: 'ساخت مجموعه', exact: true }).click()
  await expect(page.getByRole('link', { name, exact: true })).toBeVisible()
}

export async function openDeck(page: Page, name = 'شبکه'): Promise<void> {
  await page.getByRole('navigation').getByRole('link', { name: 'مجموعه‌ها', exact: true }).click()
  await page.getByRole('link', { name, exact: true }).click()
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible()
}

export async function addCard(page: Page, question: string, answer: string): Promise<void> {
  const editor = page.getByRole('region', { name: 'کارت جدید' })
  await editor.getByRole('textbox', { name: 'سؤال', exact: true }).fill(question)
  await editor.getByRole('textbox', { name: 'پاسخ', exact: true }).fill(answer)
  await editor.getByRole('button', { name: 'افزودن کارت' }).click()
  await expect(page.getByRole('heading', { name: question, exact: true })).toBeVisible()
}

export async function startStudy(page: Page, mode = 'عادی'): Promise<void> {
  await page.getByRole('link', { name: 'رفتن به جلسهٔ مطالعه' }).click()
  await page.getByRole('button', { name: `شروع مطالعهٔ ${mode}`, exact: true }).click()
  await expect(page.locator('#current-question')).toBeVisible()
}

export async function reveal(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'نمایش پاسخ', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'پاسخ', exact: true })).toBeVisible()
}

export function gradeButton(page: Page, correct: boolean) {
  return page.getByRole('button', { name: correct ? 'بلد بودم' : 'بلد نبودم', exact: true })
}

export function progress(snapshot: Snapshot, id: string) {
  const entry = snapshot.cards.find((card) => card.id === id)
  if (!entry) throw new Error(`Card ${id} is missing`)
  return { id: entry.id, box: entry.box, dueAt: entry.dueAt }
}

export async function uploadJson(page: Page, raw: string) {
  await page.getByLabel('انتخاب فایل پشتیبان JSON').setInputFiles({
    name: 'test-backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(raw),
  })
}

export async function pauseClock(page: Page): Promise<void> {
  await page.clock.install({ time: epoch - 60_000 })
  await page.clock.pauseAt(epoch)
}
