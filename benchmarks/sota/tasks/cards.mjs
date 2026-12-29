// Main-thread time per frame while somebody moves the camera over React
// components, with real pointer and wheel events.
import { withBrowser } from './browser.mjs'

export const run = (options) => withBrowser('cards', options, work)

const FRAMES = 30

async function work(browser, url, { library, nodes }) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  const errors = []
  page.on('pageerror', ({ message }) => errors.push(message))
  await page.goto(url)
  await page.waitForFunction(() => window.bench)
  await page.evaluate(
    ([name, count]) => window.bench.mount(name, count),
    [library, nodes]
  )
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Performance.enable')
  const busy = async () => {
    const { metrics } = await cdp.send('Performance.getMetrics')
    const read = (metric) =>
      metrics.find(({ name }) => name === metric).value * 1000
    return { script: read('ScriptDuration'), task: read('TaskDuration') }
  }
  const frame = () =>
    page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(resolve))
    )
  const actions = {
    async pan() {
      await page.mouse.move(640, 20)
      await page.mouse.down()
      for (let i = 0; i < FRAMES; i++) {
        await page.mouse.move(640 + i * 8, 20 + i * 3)
        await frame()
      }
      await page.mouse.up()
    },
    async zoom() {
      await page.mouse.move(640, 400)
      for (let i = 0; i < FRAMES; i++) {
        await page.mouse.wheel(0, i < FRAMES / 2 ? 40 : -40)
        await frame()
      }
    },
    async change() {
      for (let i = 0; i < FRAMES; i++) {
        await page.evaluate((place) => window.bench.change(place), i)
        await frame()
      }
    }
  }
  const result = {}
  for (const [name, play] of Object.entries(actions)) {
    // A first round warms the code up.
    await play()
    await page.waitForTimeout(400)
    const before = await busy()
    await play()
    const after = await busy()
    result[name] = {
      scriptMs: (after.script - before.script) / FRAMES,
      busyMs: (after.task - before.task) / FRAMES
    }
    await page.waitForTimeout(400)
  }
  if (errors.length > 0) throw new Error(errors[0])
  return { actions: result }
}
