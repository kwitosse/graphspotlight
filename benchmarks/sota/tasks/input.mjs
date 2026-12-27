// Delay between real input and the frame that shows it. The browser gets mouse,
// touch and key events at the pace of a 60 Hz screen, so slow frames queue up
// as they do for a person. `workMs` is the script time of the events and their
// frame, which also holds without a graphics card.
import { setTimeout as sleep } from 'node:timers/promises'

import { summarize } from '../timing.mjs'
import { withBrowser } from './browser.mjs'

const PACE_MS = 1000 / 60

export const run = (options) => withBrowser('input-page', options, work)

async function work(browser, url, options) {
  const { library, nodes, view, events, only } = options
  const webgl = library.endsWith('webgl')
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    hasTouch: true
  })
  const errors = []
  page.on('pageerror', ({ message }) => errors.push(message))
  await page.goto(url)
  await page.waitForFunction(() => window.bench)
  await page.evaluate(
    ([backend, n, zoom]) =>
      window.bench.mount(backend, n, zoom, backend !== 'webgl'),
    [webgl ? 'webgl' : 'canvas', nodes, view]
  )
  await page.waitForTimeout(1500)
  const cdp = await page.context().newCDPSession(page)
  const state = () => page.evaluate(() => window.bench.state())
  let targets = await page.evaluate((n) => window.bench.targets(n), 40)
  const free = await page.evaluate(() => window.bench.background())
  const at = (index) => targets[index % targets.length]
  const swing = (index) => Math.sin((index / events) * 2 * Math.PI) * 100
  const { mouse, keyboard } = page
  const touch = (type, ...points) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(({ x, y }, id) => ({ x, y, id }))
    })
  /** Fingers left and right of the middle. */
  const fingers = (distance) => [
    { x: 640 - distance, y: 400 },
    { x: 640 + distance, y: 400 }
  ]
  const focusList = () =>
    page.evaluate(() =>
      document.querySelector('#graph [role="listbox"]').focus()
    )

  const actions = {
    'mouse pan': {
      before: async () => {
        await mouse.move(free.x, free.y)
        await mouse.down()
      },
      step: (i) => mouse.move(free.x + swing(i), free.y + swing(i) / 2),
      after: () => mouse.up()
    },
    'mouse zoom': {
      before: () => mouse.move(640, 400),
      step: (i) => mouse.wheel(0, i % 40 < 20 ? -20 : 20)
    },
    'mouse hover': { step: (i) => mouse.move(at(i).x, at(i).y) },
    'mouse select': {
      // Only the release selects. The way there is hover.
      step: async (i, measure) => {
        await mouse.move(at(i).x, at(i).y)
        await mouse.down()
        await sleep(100)
        await measure(() => mouse.up())
      }
    },
    'mouse drag': {
      before: async () => {
        await mouse.move(at(0).x, at(0).y)
        await mouse.down()
      },
      step: (i) => mouse.move(at(0).x + swing(i), at(0).y + swing(i) / 2),
      after: () => mouse.up()
    },
    'touch pan': {
      before: () => touch('touchStart', free),
      step: (i) =>
        touch('touchMove', {
          x: free.x + swing(i),
          y: free.y + swing(i) / 2
        }),
      after: () => touch('touchEnd')
    },
    'touch zoom': {
      before: async () => {
        await touch('touchStart', fingers(150)[0])
        await touch('touchStart', ...fingers(150))
      },
      step: (i) => touch('touchMove', ...fingers(150 + swing(i))),
      after: () => touch('touchEnd')
    },
    'touch select': {
      step: async (i, measure) => {
        await touch('touchStart', at(i))
        await sleep(50)
        await measure(() => touch('touchEnd'))
      }
    },
    'touch drag': {
      before: () => touch('touchStart', at(0)),
      step: (i) =>
        touch('touchMove', {
          x: at(0).x + swing(i),
          y: at(0).y + swing(i) / 2
        }),
      after: () => touch('touchEnd')
    },
    'keyboard focus': {
      before: focusList,
      step: () => keyboard.press('ArrowRight')
    },
    'keyboard select': {
      before: focusList,
      step: () => keyboard.press('Space')
    },
    'keyboard move': {
      before: focusList,
      step: (i) => keyboard.press(i % 2 ? 'Shift+ArrowUp' : 'Shift+ArrowDown')
    }
  }

  const results = {}
  for (const [name, { before, step, after }] of Object.entries(actions)) {
    if (only && !name.includes(only)) continue
    const own = step.length > 1
    const count = own ? Math.ceil(events / 3) : events
    await page.evaluate(() => window.bench.reset())
    await page.waitForTimeout(300)
    targets = await page.evaluate((n) => window.bench.targets(n), 40)
    if (targets.length < 10) throw new Error('Too few nodes to point at.')
    await before?.()
    // A first round warms the code up.
    for (let i = 1; i <= 5; i++) await step(i, (send) => send())
    await page.waitForTimeout(300)
    await page.evaluate(() => window.bench.take())
    const delays = []
    const work = []
    const from = await state()
    let changed = false
    const collect = async () => {
      await page.waitForTimeout(own ? 100 : 300)
      const taken = await page.evaluate(() => window.bench.take())
      delays.push(...taken.delays)
      work.push(...taken.work)
    }
    const measured = async (send) => {
      await page.waitForTimeout(100)
      await page.evaluate(() => window.bench.take())
      await send()
      await collect()
    }
    for (let i = 1; i <= count; i++) {
      const next = performance.now() + PACE_MS
      await step(i, measured)
      if (i === 3) changed = (await state()) !== from
      await sleep(Math.max(0, next - performance.now()))
    }
    if (!own) await collect()
    if (!changed) throw new Error(`"${name}" changed nothing.`)
    await after?.()
    await page.waitForTimeout(300)
    results[name] = {
      delayMs: summarize(delays),
      workMs: summarize(work)
    }
  }
  return { actions: results, errors }
}
