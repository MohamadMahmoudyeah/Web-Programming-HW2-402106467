import { expect, test } from '@playwright/test'
import { card, epoch, library, pauseClock, rawStorage, seed } from './support'

test('A7 — search and due filter on mobile, keyboard focus, live deadlines and unchanged storage', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await pauseClock(page)
  await seed(page, library([
    card('a', 'TCP handshake', { answer: 'Ready' }),
    card('b', 'Protocol', { answer: 'Uses tcp', dueAt: epoch + 60_000 }),
  ]))
  await page.goto('/#/cards')
  const before = await rawStorage(page)
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'رفتن به محتوای اصلی' })).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  const search = page.getByRole('searchbox')
  await expect(search).toBeFocused()
  expect(await search.evaluate((element) => element.matches(':focus-visible'))).toBe(true)
  await search.fill('  TcP  ')
  const shown = page.getByRole('list').getByRole('heading')
  await expect(shown).toHaveText(['TCP handshake', 'Protocol'])
  await page.keyboard.press('Tab')
  const filter = page.getByLabel('وضعیت سررسید')
  await expect(filter).toBeFocused()
  await filter.selectOption('due')
  await expect(shown).toHaveText(['TCP handshake'])
  await filter.selectOption('not-due')
  await expect(shown).toHaveText(['Protocol'])
  await filter.selectOption('all')
  await page.getByRole('button', { name: 'پاک کردن جست‌وجو' }).click()
  await expect(shown).toHaveText(['TCP handshake', 'Protocol'])
  await search.fill('missing')
  await expect(page.getByRole('status')).toContainText('نتیجه‌ای پیدا نشد')
  await search.fill('TcP')
  await filter.selectOption('due')
  await page.clock.fastForward(60_000)
  await expect(shown).toHaveText(['TCP handshake', 'Protocol'])
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(await page.evaluate(() => document.documentElement.clientWidth))
  }
  expect(await page.getByRole('button', { name: 'پاک کردن جست‌وجو' }).evaluate((button) => getComputedStyle(button).transitionDuration)).toBe('0s')
  expect(await rawStorage(page)).toBe(before)
})
