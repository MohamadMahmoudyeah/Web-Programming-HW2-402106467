import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, expect, test } from '@playwright/test'
import { isRecord } from '../src/data/libraryValidation'
import { card, library, storageKey } from './support'

function devTools(socket: WebSocket) {
  let sequence = 0
  return (method: string, params: Record<string, unknown> = {}): Promise<unknown> =>
    new Promise((resolve, reject) => {
      const id = ++sequence
      function receive(event: MessageEvent) {
        if (typeof event.data !== 'string') return
        const reply: unknown = JSON.parse(event.data)
        if (!isRecord(reply) || reply.id !== id) return

        socket.removeEventListener('message', receive)
        if (reply.error) reject(new Error(JSON.stringify(reply.error)))
        else resolve(reply.result)
      }
      socket.addEventListener('message', receive)
      socket.send(JSON.stringify({ id, method, params }))
    })
}

test('A3 — native Chromium tab switch emits trusted visibilitychange and expires once', async ({ baseURL }) => {
  // Playwright emulates focus on its pages. Use direct CDP for this native-tab check only.
  const profile = await mkdtemp(join(tmpdir(), 'leitner-tabs-'))
  const browser = spawn(chromium.executablePath(), [
    '--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--no-first-run', '--remote-debugging-port=0',
    `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: 'ignore' })
  let launchError: Error | undefined
  browser.on('error', (error) => { launchError = error })
  let socket: WebSocket | undefined

  try {
    async function readPort() {
      if (launchError) throw launchError
      if (browser.exitCode !== null) throw new Error(`Native Chromium exited with code ${browser.exitCode}`)
      if (browser.signalCode !== null) throw new Error(`Native Chromium exited with signal ${browser.signalCode}`)
      const content = await readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '')
      return content.split('\n')[0]
    }
    await expect.poll(readPort, { message: 'Full Chromium launch (pnpm exec playwright install chromium)' }).toMatch(/^\d+$/)
    const response = await fetch(`http://127.0.0.1:${await readPort()}/json/list`)
    const targets: unknown = await response.json()
    if (!Array.isArray(targets)) throw new Error('Expected native Chromium page targets')
    const target: unknown = targets.find((entry: unknown) => isRecord(entry) && entry.type === 'page')
    if (!isRecord(target) || typeof target.webSocketDebuggerUrl !== 'string') throw new Error('Missing Chromium page endpoint')

    socket = new WebSocket(target.webSocketDebuggerUrl)
    await once(socket, 'open')
    const call = devTools(socket)
    async function evaluate(expression: string) {
      const reply = await call('Runtime.evaluate', { expression, returnByValue: true })
      if (!isRecord(reply) || reply.exceptionDetails || !isRecord(reply.result)) throw new Error(JSON.stringify(reply))
      return reply.result.value
    }
    function click(selector: string, label: string) {
      return evaluate(`(() => {
        const element = [...document.querySelectorAll(${JSON.stringify(selector)})]
          .find(el => el.textContent.trim() === ${JSON.stringify(label)});
        if (!element) return false;
        setTimeout(() => element.click(), 0);
        return true;
      })()`)
    }
    const state = () => evaluate(`JSON.parse(localStorage.getItem("${storageKey}")).activeSession`)

    await call('Page.navigate', { url: `${baseURL}/#/decks` })
    await expect.poll(() => evaluate('document.querySelector("h1")?.innerText')).toBe('مجموعه‌ها')
    const now = await evaluate('Date.now()')
    if (typeof now !== 'number') throw new Error('Expected Chromium wall-clock time')
    const fixture = JSON.stringify(library([
      card('a', 'First', { dueAt: now - 1_000 }),
      card('b', 'Second', { dueAt: now - 500 }),
    ]))
    await evaluate(`localStorage.setItem("${storageKey}", ${JSON.stringify(fixture)})`)
    await call('Page.reload')
    await expect.poll(() => evaluate('document.querySelector("main .record-list a")?.innerText')).toBe('شبکه')
    expect(await click('main a', 'شبکه')).toBe(true)
    await expect.poll(() => evaluate('document.querySelector("h1")?.innerText')).toBe('شبکه')
    expect(await click('main a', 'رفتن به جلسهٔ مطالعه')).toBe(true)
    await expect.poll(() => evaluate('document.querySelector("h1")?.innerText')).toBe('جلسهٔ مطالعه')
    await evaluate(`(() => {
      const started = Date.now();
      window.offset = 0;
      Date.now = () => started + window.offset;
      window.visibilityEvents = [];
      document.addEventListener('visibilitychange', event => {
        window.visibilityEvents.push(document.visibilityState + ':' + event.isTrusted);
      });
    })()`)
    expect(await click('main button', 'شروع مطالعهٔ زمان‌دار')).toBe(true)
    await expect.poll(() => evaluate('document.querySelector("#current-question")?.innerText')).toBe('First')

    const other = await call('Target.createTarget', { url: 'about:blank' })
    if (!isRecord(other) || typeof other.targetId !== 'string') throw new Error('Could not open a second Chromium tab')
    await call('Target.activateTarget', { targetId: other.targetId })
    await expect.poll(() => evaluate('window.visibilityEvents')).toContain('hidden:true')
    expect(await state()).toMatchObject({ currentIndex: 0, wrongCount: 0, timeoutCount: 0 })
    await evaluate('window.offset = 16_000')
    await call('Page.bringToFront')
    await expect.poll(() => evaluate('window.visibilityEvents')).toContain('visible:true')
    await expect.poll(state).toMatchObject({ currentIndex: 1, wrongCount: 1, timeoutCount: 1 })
    await expect.poll(() => evaluate('document.querySelector("[role=timer]")?.innerText')).toContain('۱۵ ثانیه')
    await call('Target.closeTarget', { targetId: other.targetId })
  } finally {
    socket?.close()
    if (browser.pid && browser.exitCode === null && browser.signalCode === null) {
      const closed = once(browser, 'exit')
      browser.kill()
      await closed
    }
    await rm(profile, { recursive: true, force: true })
  }
})
