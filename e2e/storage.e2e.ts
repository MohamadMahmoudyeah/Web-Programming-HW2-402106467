import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { card, data, epoch, library, openDeck, rawStorage, seed, startStudy, storageKey, uploadJson, writeRaw } from './support'

test('A5 — missing key and broken JSON leave raw storage untouched on mount', async ({ page }) => {
  await page.goto('/#/decks')
  await expect(page.getByRole('status')).toHaveText('هنوز مجموعه‌ای نساخته‌اید.')
  expect(await rawStorage(page)).toBeNull()
  const raw = '{"schemaVersion":1,'
  await writeRaw(page, raw)
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('دادهٔ ذخیره‌شده ناقص یا خراب است')
  expect(await rawStorage(page)).toBe(raw)
})

test('A5 — a missing box drops only the damaged card without rewriting raw data', async ({ page }) => {
  await page.goto('/#/decks')
  const raw = JSON.stringify({
    ...library(),
    cards: [{ ...card('a', 'Damaged'), box: undefined }, card('b', 'Healthy')],
  })
  await writeRaw(page, raw)
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('داده‌های سالم بازیابی شدند')
  await openDeck(page)
  await expect(page.getByRole('heading', { name: 'Healthy', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Damaged', exact: true })).toHaveCount(0)
  expect(await rawStorage(page)).toBe(raw)
})

test('A5 — a failed review write preserves the active card and the saved bytes', async ({ page }) => {
  await page.clock.setFixedTime(epoch)
  await seed(page, library([card('a', 'First'), card('b', 'Second', { dueAt: epoch - 500 })]))
  await openDeck(page)
  await startStudy(page)
  await page.getByRole('button', { name: 'نمایش پاسخ' }).click()
  const before = await rawStorage(page)
  await page.evaluate((key) => {
    const setItem = Storage.prototype.setItem
    Storage.prototype.setItem = function (name, value) {
      if (name === key) throw new DOMException('Test quota failure', 'QuotaExceededError')
      return setItem.call(this, name, value)
    }
  }, storageKey)
  await page.getByRole('button', { name: 'بلد بودم', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('تغییر ذخیره نشد')
  await expect(page.locator('#current-question')).toHaveText('First')
  expect(await rawStorage(page)).toBe(before)
})

test('A6 — a downloaded Cloze backup imports intact and replaces the active session only on confirm', async ({ page }) => {
  await page.clock.setFixedTime(epoch)
  const fixture = library([
    { ...card('a', 'پروتکل […] است.', { box: 4, answer: 'پروتکل «TCP» است.' }), clozeSourceId: 'source' },
  ], { clozeSources: [{ id: 'source', deckId: 'lab', text: 'پروتکل [[TCP]] است.', cardIds: ['a'] }] })
  await seed(page, fixture)
  await openDeck(page)
  await startStudy(page)
  await page.getByRole('link', { name: 'تنظیمات', exact: true }).click()
  const downloadEvent = page.waitForEvent('download')
  await page.getByRole('button', { name: 'دانلود پشتیبان JSON' }).click()
  const downloaded = await downloadEvent
  expect(downloaded.suggestedFilename()).toMatch(/^leitner-backup-\d{4}-\d{2}-\d{2}\.json$/)
  const path = await downloaded.path()
  const raw = await readFile(path, 'utf8')
  expect(JSON.parse(raw)).toEqual({
    schemaVersion: 1, decks: fixture.decks, cards: fixture.cards, clozeSources: fixture.clozeSources,
  })

  const before = await rawStorage(page)
  await page.getByLabel('انتخاب فایل پشتیبان JSON').setInputFiles(path)
  await expect(page.getByText('در صورت جایگزینی موفق، جلسهٔ مطالعهٔ فعال پاک می‌شود.')).toBeVisible()
  await page.getByRole('button', { name: 'لغو جایگزینی' }).click()
  await expect(page.getByRole('status')).toContainText('جایگزینی لغو شد')
  expect(await rawStorage(page)).toBe(before)

  await page.getByLabel('انتخاب فایل پشتیبان JSON').setInputFiles(path)
  await page.getByRole('button', { name: 'تأیید جایگزینی' }).click()
  await expect(page.getByRole('status')).toContainText('جایگزین شدند')
  await page.reload()
  expect(await data(page)).toEqual(fixture)
})

test('A6 — malformed JSON, invalid version and box, duplicate ID, orphan, and broken Cloze relation preserve raw bytes', async ({ page }) => {
  const fixture = library([card('a', 'First')])
  await seed(page, fixture)
  await page.getByRole('link', { name: 'تنظیمات', exact: true }).click()
  const before = await rawStorage(page)
  const valid = { schemaVersion: 1, decks: fixture.decks, cards: fixture.cards }
  for (const [name, raw, message] of [
    ['malformed JSON', '{"schemaVersion":1,', 'فایل JSON ناقص یا خراب است'],
    ['unknown version', JSON.stringify({ ...valid, schemaVersion: 2 }), 'نسخهٔ این فایل پشتیبانی نمی‌شود'],
    ['invalid box', JSON.stringify({ ...valid, cards: [{ ...card('a', 'First'), box: 8 }] }), 'یکی از کارت‌های فایل فیلد نامعتبر دارد'],
    ['duplicate ID', JSON.stringify({ ...valid, cards: [valid.cards[0], valid.cards[0]] }), 'شناسهٔ کارت تکراری'],
    ['orphan card', JSON.stringify({ ...valid, cards: [card('a', 'First', { deckId: 'missing' })] }), 'مجموعه‌ای ناموجود'],
    ['broken Cloze relation', JSON.stringify({ ...valid, clozeSources: [{ id: 'source', deckId: 'lab', text: '[[A]]', cardIds: ['missing'] }] }), 'ارتباط منبع Cloze'],
  ]) {
    await test.step(name, async () => {
      await uploadJson(page, raw)
      await expect(page.getByRole('alert')).toContainText(message)
      await expect(page.getByRole('button', { name: 'تأیید جایگزینی' })).toHaveCount(0)
      expect(await rawStorage(page)).toBe(before)
    })
  }
})
