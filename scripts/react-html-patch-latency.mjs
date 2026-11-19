import assert from 'node:assert/strict'
import process from 'node:process'
import { chromium } from '@playwright/test'

const [baseUrl, executablePath] = process.argv.slice(2)
assert(
  baseUrl,
  'Usage: node scripts/react-html-patch-latency.mjs <url> [chromium]'
)
const browser = await chromium.launch({ executablePath })
const samples = []
try {
  for (let repetition = 0; repetition < 8; repetition++) {
    // Alternate order to reduce coupling to host warm-up and competing work.
    const modes =
      repetition % 2 === 0 ? ['default', 'stable'] : ['stable', 'default']
    for (const cards of modes) {
      const page = await browser.newPage({
        viewport: { width: 1000, height: 740 }
      })
      const errors = []
      page.on('pageerror', (error) => errors.push(String(error)))
      const url = new globalThis.URL(baseUrl)
      url.searchParams.set('cards', cards)
      await page.goto(url.toString())
      const title = page.locator('[data-graphora-html-node="0"] strong')
      await title.waitFor()
      assert.match(await title.innerText(), /Service 0 · 0/)
      await title.evaluate((element) => {
        const patch = globalThis.document.querySelector('#patch')
        patch.addEventListener(
          'click',
          () => {
            const start = globalThis.performance.now()
            const observer = new globalThis.MutationObserver(() => {
              if (!element.textContent.endsWith('· 1')) return
              globalThis.reactHtmlPatchToTitleMs =
                globalThis.performance.now() - start
              observer.disconnect()
            })
            observer.observe(element, {
              childList: true,
              subtree: true,
              characterData: true
            })
          },
          { capture: true, once: true }
        )
      })
      await page.locator('#patch').click()
      await page.waitForFunction(() =>
        Number.isFinite(globalThis.reactHtmlPatchToTitleMs)
      )
      const elapsedMs = await page.evaluate(
        () => globalThis.reactHtmlPatchToTitleMs
      )
      samples.push({ repetition, cards, warmup: repetition === 0, elapsedMs })
      assert.deepEqual(errors, [])
      await page.close()
    }
  }
} finally {
  await browser.close()
  globalThis.console.log(
    JSON.stringify({ baseUrl, chromium: browser.version(), samples }, null, 2)
  )
}
