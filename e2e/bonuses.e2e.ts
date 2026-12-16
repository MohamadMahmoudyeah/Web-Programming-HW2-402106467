import { expect, test } from '@playwright/test'
import { card, data, epoch, gradeButton, library, openDeck, pauseClock, progress, rawStorage, reveal, seed, startStudy } from './support'

test('B1 — exact Undo/Redo deadlines, fresh-answer branch, reload and normal history', async ({ page }) => {
  await page.clock.setFixedTime(epoch)
  await seed(page, library([
    card('a', 'First', { dueAt: epoch - 400 }),
    card('b', 'Second', { box: 3, dueAt: epoch - 300 }),
    card('c', 'Third', { dueAt: epoch - 200 }),
    card('d', 'Fourth', { dueAt: epoch - 100 }),
  ]))
  await openDeck(page)
  await startStudy(page)
  await reveal(page)
  await gradeButton(page, true).click()
  await expect(page.locator('#current-question')).toHaveText('Second')
  await reveal(page)
  await gradeButton(page, false).click()
  await expect(page.locator('#current-question')).toHaveText('Third')
  expect((await data(page)).activeSession).toMatchObject({ correctCount: 1, wrongCount: 1, changedBoxCount: 2 })

  const undo = page.getByRole('button', { name: 'واگرد پاسخ' })
  const redo = page.getByRole('button', { name: 'بازاجرای پاسخ' })
  await undo.click()
  await expect(page.locator('#current-question')).toHaveText('Second')
  expect(progress(await data(page), 'b')).toEqual({ id: 'b', box: 3, dueAt: epoch - 300 })
  expect((await data(page)).activeSession).toMatchObject({ phase: 'answer', correctCount: 1, wrongCount: 0, changedBoxCount: 1 })
  await page.clock.setFixedTime(epoch + 90_000)
  await redo.click()
  await expect(page.locator('#current-question')).toHaveText('Third')
  expect(progress(await data(page), 'b')).toEqual({ id: 'b', box: 1, dueAt: epoch + 60_000 })
  expect((await data(page)).activeSession).toMatchObject({ correctCount: 1, wrongCount: 1, changedBoxCount: 2 })

  await undo.click()
  await gradeButton(page, true).click()
  await expect(redo).toBeDisabled()
  expect(progress(await data(page), 'b')).toEqual({ id: 'b', box: 4, dueAt: epoch + 570_000 })
  await undo.click()
  const before = await rawStorage(page)
  await page.reload()
  await expect(page.locator('#current-question')).toHaveText('Second')
  await expect(gradeButton(page, true)).toBeVisible()
  await expect(undo).toBeDisabled()
  await expect(redo).toBeDisabled()
  expect(await rawStorage(page)).toBe(before)
})

test('B1 — timed review never enables either history control', async ({ page }) => {
  await pauseClock(page)
  await seed(page, library([card('a', 'First'), card('b', 'Second', { dueAt: epoch - 500 })]))
  await openDeck(page)
  await startStudy(page, 'زمان‌دار')
  await reveal(page)
  await gradeButton(page, true).click()
  await expect(page.locator('#current-question')).toHaveText('Second')
  await expect(page.getByRole('button', { name: 'واگرد پاسخ' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'بازاجرای پاسخ' })).toBeDisabled()
})

test('B2 — written quiz includes future and Cloze cards and leaves review bytes unchanged', async ({ page }) => {
  await page.clock.setFixedTime(epoch)
  await seed(page, library([
    card('a', 'Future question?', { answer: 'Future answer', dueAt: epoch + 100_000 }),
    card('b', 'Which protocol?', { answer: 'UDP' }),
    { ...card('c', 'پایتخت ایران […] است.', { answer: 'پایتخت ایران «تهران» است.', dueAt: epoch - 500 }), clozeSourceId: 'source' },
  ], { clozeSources: [{ id: 'source', deckId: 'lab', text: 'پایتخت ایران [[تهران]] است.', cardIds: ['c'] }] }))
  await openDeck(page)
  await startStudy(page)
  await reveal(page)
  const before = await rawStorage(page)
  await page.getByRole('link', { name: 'بازگشت به کارت‌های مجموعه' }).click()
  await page.getByRole('link', { name: 'شروع آزمون نوشتاری' }).click()
  const input = page.getByRole('textbox', { name: 'پاسخ شما', exact: true })
  await expect(page.locator('#quiz-question')).toHaveText('Future question?')
  await expect(page.getByText('Future answer', { exact: true })).toHaveCount(0)
  await expect(input).toBeFocused()
  await input.fill('  Future answer  ')
  await input.press('Enter')
  await expect(page.getByText('پاسخ درست بود.')).toBeVisible()
  await page.getByRole('button', { name: 'کارت بعد' }).click()
  await expect(page.locator('#quiz-question')).toHaveText('Which protocol?')
  await input.fill('TCP')
  await page.locator('.study-card form').evaluate((form) => {
    if (!(form instanceof HTMLFormElement)) throw new Error('Expected a quiz form')
    form.requestSubmit()
    form.requestSubmit()
  })
  await expect(page.getByText('پاسخ غلط بود.')).toBeVisible()
  await page.getByRole('button', { name: 'کارت بعد' }).click()
  await expect(page.locator('#quiz-question')).toHaveText('پایتخت ایران […] است.')
  await input.fill('تهران')
  await input.press('Enter')
  await expect(page.getByText('پاسخ درست بود.')).toBeVisible()
  await page.getByRole('button', { name: 'مشاهدهٔ نتیجه' }).click()
  await expect(page.locator('.study-stats dd')).toHaveText(['۲', '۱'])
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await expect(page.getByRole('listitem').locator('p')).toHaveText(['Which protocol?', 'TCP', 'UDP'])
  expect(await rawStorage(page)).toBe(before)
  await page.getByRole('link', { name: 'ادامهٔ مطالعه' }).click()
  await expect(page.locator('#current-question')).toHaveText('Which protocol?')
  await expect(gradeButton(page, true)).toBeVisible()
  expect(await rawStorage(page)).toBe(before)
})
