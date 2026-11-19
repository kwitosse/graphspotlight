import assert from 'node:assert/strict'
import process from 'node:process'
import { chromium } from '@playwright/test'

const [baseUrl, executablePath] = process.argv.slice(2)
assert(
  baseUrl,
  'Usage: node scripts/react-html-performance.mjs <url> [chromium]'
)
const browser = await chromium.launch({ executablePath })
const samples = []
try {
  for (const mode of ['react', 'vanilla']) {
    for (let repetition = 0; repetition < 6; repetition++) {
      const page = await browser.newPage({
        viewport: { width: 1000, height: 740 }
      })
      const errors = []
      page.on('pageerror', (error) => errors.push(String(error)))
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text())
      })
      const url = new globalThis.URL(baseUrl)
      url.searchParams.set('mode', mode)
      await page.goto(url.toString())
      const first = page.locator('[data-graphora-html-node="0"]')
      const input = first.getByRole('textbox')
      await input.waitFor()
      const read = () => page.evaluate(() => globalThis.readReactHtmlEvidence())
      const settle = () =>
        page.evaluate(async () => {
          for (let frame = 0; frame < 5; frame++)
            await new Promise(globalThis.requestAnimationFrame)
        })
      await settle()
      const counters = {}
      const record = async (label, operation) => {
        const before = await read()
        const start = globalThis.performance.now()
        await operation()
        await settle()
        const elapsedMs = globalThis.performance.now() - start
        const after = await read()
        counters[label] = Object.fromEntries(
          Object.entries(before)
            .filter(([, value]) => typeof value === 'number')
            .map(([key, value]) => [key, after[key] - value])
        )
        counters[label].elapsedMs = elapsedMs
        return after
      }
      const initial = await read()
      await input.focus()
      await input.pressSequentially('retained text')
      await record('camera', async () => {
        await page.locator('#pan').evaluate((button) => button.click())
      })
      assert.equal(
        await input.evaluate(
          (element) => globalThis.document.activeElement === element
        ),
        true
      )
      assert.equal(await input.inputValue(), 'retained text')
      const surface = await page.locator('#surface').boundingBox()
      const target = await page.evaluate(() => globalThis.reactHtmlHoverPoint())
      const hovered = await record('hover', () =>
        page.mouse.move(surface.x + target.x, surface.y + target.y)
      )
      assert.equal(hovered.hovered, '8')
      const selected = await record('selection', () =>
        page.locator('#select').click()
      )
      assert.deepEqual(selected.selected, ['0'])
      await record('data', () => page.locator('#patch').click())
      assert.match(await first.locator('strong').innerText(), /Service 0 · 1/)
      assert.match(
        await page.locator('#inspector').innerText(),
        /24 \/ Service 0 \/ 1/
      )
      await input.focus()
      await page.keyboard.press('Tab')
      const details = first.locator('summary')
      assert.equal(
        await details.evaluate(
          (element) => globalThis.document.activeElement === element
        ),
        true
      )
      const resized = await record('resize', () => page.keyboard.press('Enter'))
      const height = (state) =>
        state.measured.find(({ id }) => id === '0')?.height
      assert(
        height(resized) > height(initial),
        'Keyboard expansion must update measured geometry'
      )
      for (const action of ['filter', 'group']) {
        await input.focus()
        const toggle = () =>
          page.locator('#' + action).evaluate((button) => button.click())
        const hidden = await record(action + 'Out', toggle)
        assert.equal(await first.count(), 0)
        assert.equal(
          await page
            .getByRole('group', { name: 'Graph detail cards' })
            .evaluate(
              (element) => globalThis.document.activeElement === element
            ),
          true
        )
        assert.equal(height(hidden), height(resized))
        const shown = await record(action + 'In', toggle)
        assert.equal(await input.inputValue(), 'retained text')
        assert.equal(height(shown), height(resized))
        assert.equal(shown.mounted, 8)
      }
      const disposed = await record('destroy', () =>
        page.locator('#destroy').click()
      )
      assert.equal(disposed.mounted, 0)
      assert.equal(disposed.graphUnsubscriptions, disposed.graphSubscriptions)
      assert.equal(disposed.cardCleanups, disposed.cardSetups)
      assert.equal(disposed.inspectorCleanups, disposed.inspectorSetups)
      assert.deepEqual(errors, [])
      samples.push({
        mode,
        repetition,
        warmup: repetition === 0,
        initial,
        counters
      })
      await page.close()
    }
  }
} finally {
  await browser.close()
  globalThis.console.log(
    JSON.stringify({ baseUrl, chromium: browser.version(), samples }, null, 2)
  )
}
