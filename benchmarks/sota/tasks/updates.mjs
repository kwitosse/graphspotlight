// Script time per frame while an app changes one node, or adds a few, in every
// frame. Shows what the way through the props of a framework costs.
import { withBrowser } from './browser.mjs'

export const run = (options) => withBrowser('updates', options, work)

async function work(browser, url, { library, nodes, frames }) {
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
  const read = async () => {
    const { metrics } = await cdp.send('Performance.getMetrics')
    const of = (metric) =>
      metrics.find(({ name }) => name === metric).value * 1000
    return { script: of('ScriptDuration'), task: of('TaskDuration') }
  }
  const play = (action, times) =>
    page.evaluate(([a, n]) => window.bench.play(a, n), [action, times])
  const scriptMs = {}
  // With the painting. Without a graphics card, a copy between two canvases
  // paints within the script, so script time alone cannot compare removals.
  const busyMs = {}
  const actions = library.startsWith('graphspotlight')
    ? ['change', 'add', 'addUnplaced', 'remove', 'replace']
    : ['change', 'add']
  for (const action of actions) {
    // A first round warms the code up.
    await play(action, 10)
    const before = await read()
    await play(action, frames)
    const after = await read()
    scriptMs[action] = (after.script - before.script) / frames
    busyMs[action] = (after.task - before.task) / frames
  }
  if (errors.length > 0) throw new Error(errors[0])
  return { scriptMs, busyMs }
}
