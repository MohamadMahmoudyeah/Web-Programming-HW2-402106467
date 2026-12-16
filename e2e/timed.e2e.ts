import { expect, test } from '@playwright/test'
import { card, data, epoch, gradeButton, library, openDeck, pauseClock, reveal, seed, startStudy } from './support'

const fixture = () => library([
  card('a', 'First', { box: 3, dueAt: epoch - 300 }),
  card('b', 'Second', { dueAt: epoch - 200 }),
  card('c', 'Third', { dueAt: epoch - 100 }),
])

test('A3 — timer boundaries, timeout once, reveal and double click', async ({ page }) => {
  await pauseClock(page)
  await seed(page, fixture())
  await openDeck(page)
  await startStudy(page, 'زمان‌دار')
  const warning = page.locator('.study-clock')
  await expect(page.getByRole('timer')).toContainText('۱۵ ثانیه')
  await page.clock.runFor(9_999)
  await expect(warning).toHaveAttribute('data-warning', 'false')
  await page.clock.runFor(1)
  await expect(warning).toHaveAttribute('data-warning', 'true')
  await expect(page.getByRole('timer')).toContainText('۵ ثانیه')
  await page.clock.runFor(4_999)
  await expect(page.locator('#current-question')).toHaveText('First')
  expect((await data(page)).activeSession).toMatchObject({ wrongCount: 0, timeoutCount: 0 })
  await page.clock.runFor(1)
  await expect(page.locator('#current-question')).toHaveText('Second')
  await expect(page.getByRole('timer')).toContainText('۱۵ ثانیه')
  expect((await data(page)).activeSession).toMatchObject({ wrongCount: 1, timeoutCount: 1 })
  expect((await data(page)).cards[0]).toMatchObject({ box: 1, dueAt: epoch + 75_000 })

  await page.clock.runFor(3_000)
  await reveal(page)
  await expect(page.getByRole('timer')).toContainText('۱۲ ثانیه')
  await gradeButton(page, true).evaluate((button) => {
    if (!(button instanceof HTMLButtonElement)) {
      throw new Error('Expected an HTML button for the double-click grading test')
    }
    button.click()
    button.click()
  })
  await expect(page.locator('#current-question')).toHaveText('Third')
  expect((await data(page)).activeSession).toMatchObject({ correctCount: 1, wrongCount: 1, timeoutCount: 1 })
  await page.getByRole('button', { name: 'پایان زودهنگام' }).click()
  await expect(page.locator('.study-stats dd').nth(2)).toHaveText('۱')
})

test('A3 — a grading click at the deadline records timeout before the pending callback', async ({ page }) => {
  await pauseClock(page)
  await seed(page, fixture())
  await openDeck(page)
  await startStudy(page, 'زمان‌دار')
  await reveal(page)
  await page.clock.setSystemTime(epoch + 15_000)
  await gradeButton(page, true).click()
  await expect(page.locator('#current-question')).toHaveText('Second')
  expect((await data(page)).activeSession).toMatchObject({ correctCount: 0, wrongCount: 1, timeoutCount: 1 })
  await page.clock.runFor(1)
  expect((await data(page)).activeSession).toMatchObject({ currentIndex: 1, wrongCount: 1, timeoutCount: 1 })
})

test('A3 — synthetic visibilitychange catches expiry with no ticks', async ({ page }) => {
  await pauseClock(page)
  await seed(page, fixture())
  await openDeck(page)
  await startStudy(page, 'زمان‌دار')
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.clock.setSystemTime(epoch + 17_000)
  expect((await data(page)).activeSession).toMatchObject({ wrongCount: 0 })
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(page.locator('#current-question')).toHaveText('Second')
  await page.clock.runFor(5_000)
  expect((await data(page)).activeSession).toMatchObject({ currentIndex: 1, wrongCount: 1, timeoutCount: 1 })
  await page.evaluate(() => {
    Reflect.deleteProperty(document, 'visibilityState')
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(page.getByRole('timer')).toContainText('۱۵ ثانیه')
  await page.clock.runFor(1_000)
  await expect(page.getByRole('timer')).toContainText('۱۴ ثانیه')
})
