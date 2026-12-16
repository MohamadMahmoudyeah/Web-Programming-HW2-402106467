import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { addDeck, data, epoch, gradeButton, openDeck, progress, rawStorage, reveal, startStudy } from './support'

function sourcePanel(page: Page) {
  return page.getByRole('region', { name: 'منابع Cloze' })
}

async function createSource(page: Page, text: string) {
  const panel = sourcePanel(page)
  await panel.getByRole('button', { name: 'منبع Cloze جدید' }).click()
  await panel.getByLabel('متن منبع Cloze').fill(text)
  await panel.getByRole('button', { name: 'ساخت کارت‌های Cloze' }).click()
  await expect(panel.getByText(text, { exact: true })).toBeVisible()
}

async function previewSource(page: Page, text: string) {
  const panel = sourcePanel(page)
  await panel.getByRole('button', { name: 'ویرایش منبع Cloze' }).click()
  await panel.getByLabel('متن منبع Cloze').fill(text)
  await panel.getByRole('button', { name: 'بررسی نگاشت' }).click()
  await expect(panel.getByRole('group', { name: 'نگاشت جای خالی‌ها' })).toBeVisible()
  return panel
}

async function saveSource(page: Page, text: string) {
  await sourcePanel(page).getByRole('button', { name: 'ذخیرهٔ منبع' }).click()
  await expect(sourcePanel(page).getByText(text, { exact: true })).toBeVisible()
}

test('C1 — insertion, context edit, reorder and removal preserve exact progress and survive reload', async ({ page }) => {
  await page.clock.setFixedTime(epoch)
  await page.goto('/#/decks')
  await addDeck(page, 'شبکه')
  await openDeck(page)
  await createSource(page, '[[A]] [[B]]')
  const [a, b] = (await data(page)).clozeSources?.[0].cardIds ?? []
  await startStudy(page)
  for (let i = 0; i < 2; i++) {
    const text = await page.locator('#current-question').textContent()
    expect(['[…] B', 'A […]']).toContain(text)
    await reveal(page)
    await expect(page.locator('.study-answer .card-text')).toHaveText(text === '[…] B' ? '«A» B' : 'A «B»')
    await gradeButton(page, text === '[…] B').click()
  }
  await expect(page.getByRole('heading', { name: 'نتیجهٔ جلسه' })).toBeVisible()
  const original = await data(page)
  expect(progress(original, a)).toEqual({ id: a, box: 2, dueAt: epoch + 172_800_000 })
  expect(progress(original, b)).toEqual({ id: b, box: 1, dueAt: epoch + 86_400_000 })
  await openDeck(page)

  const stages = [
    '[[X]] [[A]] [[B]]',
    'آغاز [[X]] [[A]] و [[B]] پایان',
    'آغاز [[B]] و [[X]] [[A]] پایان',
    'آغاز [[B]] و [[X]] پایان',
  ]
  let x: string | undefined
  for (const [index, text] of stages.entries()) {
    await previewSource(page, text)
    await saveSource(page, text)
    const current = await data(page)
    x ??= current.clozeSources?.[0].cardIds[0]
    if (!x) throw new Error('Inserted Cloze card was not stored')
    expect(progress(current, b)).toEqual(progress(original, b))
    expect(progress(current, x)).toEqual({ id: x, box: 1, dueAt: epoch })
    if (index < 3) {
      expect(progress(current, a)).toEqual(progress(original, a))
    } else {
      expect(current.cards.find(({ id }) => id === a)).toBeUndefined()
      expect(current.clozeSources?.[0].cardIds).toEqual([b, x])
    }
  }
  const beforeReload = await rawStorage(page)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'آغاز B و […] پایان' })).toBeVisible()
  expect(await rawStorage(page)).toBe(beforeReload)
})

test('C1 — duplicate and changed blanks require explicit identity; malformed edits write nothing', async ({ page }) => {
  await page.goto('/#/decks')
  await addDeck(page, 'شبکه')
  await openDeck(page)
  await createSource(page, 'قبل [[Same]] بعد [[Same]]')
  const before = await data(page)
  const [a, b] = before.clozeSources?.[0].cardIds ?? []
  const panel = await previewSource(page, 'بعد [[New]] قبل [[Same]]')
  await expect(panel.getByRole('combobox').nth(0)).toHaveValue('')
  await expect(panel.getByRole('combobox').nth(1)).toHaveValue('')
  const raw = await rawStorage(page)
  await panel.getByRole('button', { name: 'ذخیرهٔ منبع' }).click()
  await expect(panel.getByRole('alert')).toContainText('برای هر جای خالی')
  expect(await rawStorage(page)).toBe(raw)
  await panel.getByRole('combobox').nth(0).selectOption(`card:${b}`)
  await panel.getByRole('combobox').nth(1).selectOption(`card:${a}`)
  await saveSource(page, 'بعد [[New]] قبل [[Same]]')
  const updated = await data(page)
  expect(updated.clozeSources?.[0].cardIds).toEqual([b, a])
  expect(progress(updated, a)).toEqual(progress(before, a))
  expect(progress(updated, b)).toEqual(progress(before, b))
  expect(updated.cards.find(({ id }) => id === b)?.answer).toBe('بعد «New» قبل Same')

  await panel.getByRole('button', { name: 'ویرایش منبع Cloze' }).click()
  const validRaw = await rawStorage(page)
  for (const invalid of ['plain', '[[ ]]', '[[A', '[[A [[B]]]]']) {
    await panel.getByLabel('متن منبع Cloze').fill(invalid)
    await panel.getByRole('button', { name: 'بررسی نگاشت' }).click()
    await expect(panel.getByRole('alert')).toBeVisible()
    expect(await rawStorage(page)).toBe(validRaw)
  }
})
