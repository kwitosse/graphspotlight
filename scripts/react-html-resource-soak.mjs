import assert from 'node:assert/strict'
import process from 'node:process'
import { chromium } from '@playwright/test'

const [baseUrl, executablePath] = process.argv.slice(2)
assert(
  baseUrl,
  'Usage: node scripts/react-html-resource-soak.mjs <url> [chromium]'
)
const browser = await chromium.launch({ executablePath })
const results = []
try {
  for (const mode of ['vanilla', 'react']) {
    const url = new globalThis.URL(baseUrl)
    url.searchParams.set('mode', mode)
    const page = await browser.newPage({
      viewport: { width: 1000, height: 740 }
    })
    const session = await page.context().newCDPSession(page)
    const errors = []
    page.on('pageerror', (error) => errors.push(String(error)))
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
    await page.goto(url.toString())
    const first = page.locator('[data-graphora-html-node="0"]')
    const input = first.getByRole('textbox')
    await input.fill('unchanged across card lifetimes')
    const read = () => page.evaluate(() => globalThis.readReactHtmlEvidence())
    const checkpoint = async (iteration, phase) => {
      await session.send('HeapProfiler.collectGarbage')
      const dom = await session.send('Memory.getDOMCounters')
      const heap = await session.send('Runtime.getHeapUsage')
      const owned = await read()
      results.push({ mode, iteration, phase, dom, heap, owned })
      if (phase === 'mounted') {
        assert.equal(owned.mounted, 8)
        if (mode === 'react')
          assert.equal(owned.cardSetups - owned.cardCleanups, 8)
      } else {
        assert.equal(owned.mounted, 0)
        assert.equal(owned.cardSetups, owned.cardCleanups)
        assert.equal(owned.inspectorSetups, owned.inspectorCleanups)
        assert.equal(owned.graphSubscriptions, owned.graphUnsubscriptions)
      }
    }
    for (let iteration = 1; iteration <= 35; iteration++) {
      await page.locator('#patch').click()
      for (const action of ['filter', 'group']) {
        const toggle = page.locator('#' + action)
        await toggle.click()
        await first.waitFor({ state: 'detached' })
        await toggle.click()
        await input.waitFor()
        assert.equal(
          await input.inputValue(),
          'unchanged across card lifetimes'
        )
      }
      if ([5, 15, 25, 35].includes(iteration))
        await checkpoint(iteration, 'mounted')
    }
    await page.locator('#destroy').click()
    await checkpoint(35, 'destroyed')
    assert.deepEqual(errors, [])
    await page.close()
  }
} finally {
  await browser.close()
  globalThis.console.log(
    JSON.stringify({ baseUrl, chromium: browser.version(), results }, null, 2)
  )
}
