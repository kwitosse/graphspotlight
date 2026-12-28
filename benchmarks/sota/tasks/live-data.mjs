// New nodes keep arriving while somebody moves the pointer. Shows if the graph
// stays quick, forgets input, moves old nodes or collects memory.
import { withBrowser } from './browser.mjs'

export const run = (options) => withBrowser('updates', options, work)

async function work(browser, url, { library, nodes, perSecond, seconds }) {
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
  const script = async () => {
    const { metrics } = await cdp.send('Performance.getMetrics')
    return metrics.find(({ name }) => name === 'ScriptDuration').value * 1000
  }
  const heap = async () => {
    await cdp.send('HeapProfiler.collectGarbage')
    return (await cdp.send('Runtime.getHeapUsage')).usedSize / 1000
  }
  const stream = (time) =>
    page.evaluate(
      ([rate, duration]) => window.bench.stream(rate, duration),
      [perSecond, time]
    )
  // Warms the code up.
  await stream(2)
  const heapBefore = await heap()
  const scriptBefore = await script()
  let isRunning = true
  const streaming = stream(seconds).finally(() => (isRunning = false))
  let moves = 0
  while (isRunning) {
    const angle = moves / 40
    await page.mouse.move(
      640 + 400 * Math.cos(angle),
      400 + 250 * Math.sin(angle)
    )
    moves += 1
    await new Promise((resolve) => setTimeout(resolve, 16))
  }
  const { sent, frames, delays, moved } = await streaming
  const scriptMs = ((await script()) - scriptBefore) / frames.length
  const heapPerNodeKB = ((await heap()) - heapBefore) / sent
  if (errors.length > 0) throw new Error(errors[0])
  const p95 = (values) =>
    values.sort((a, b) => a - b)[Math.floor(values.length * 0.95)]
  return {
    sent,
    moves,
    scriptMs,
    frameMs: { p95: p95(frames), longest: frames.at(-1) },
    delayMs: { p95: p95(delays), longest: delays.at(-1) },
    // The last moves can arrive after the end.
    lostMoves: Math.max(0, moves - delays.length - 2),
    moved,
    heapPerNodeKB
  }
}
