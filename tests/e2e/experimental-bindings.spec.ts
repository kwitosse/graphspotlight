import { expect, test, type Page } from '@playwright/test'
import type { GraphEngine } from '@graphspotlight/engine'

interface Probes {
  readonly workers: Set<Worker>
  readonly recordings: Map<
    EventTarget,
    Map<EventListenerOrEventListenerObject, string>
  >
  workerStarts: number
}

declare global {
  interface Window {
    graphspotlightExample?: GraphEngine
    bindingProbes?: Probes
  }
}

/** Where the first node is drawn, in pixels of the Canvas. */
function firstNode(page: Page): Promise<{ x: number; y: number }> {
  return page.evaluate(() => {
    const engine = window.graphspotlightExample!
    const viewport = engine.getViewport()
    const position = engine.snapshot().nodes[0].position!
    return {
      x: viewport.width / 2 + (position.x - viewport.center.x) * viewport.zoom,
      y: viewport.height / 2 + (position.y - viewport.center.y) * viewport.zoom
    }
  })
}

for (const framework of ['svelte', 'angular']) {
  test(`${framework} binds graph updates, selection and teardown`, async ({
    page
  }) => {
    await page.addInitScript(() => {
      const probes: Probes = {
        workers: new Set(),
        recordings: new Map(),
        workerStarts: 0
      }
      window.bindingProbes = probes
      const NativeWorker = window.Worker
      window.Worker = class extends NativeWorker {
        constructor(url: string | URL, options?: WorkerOptions) {
          super(url, options)
          probes.workers.add(this)
          probes.workerStarts++
        }
        override terminate(): void {
          probes.workers.delete(this)
          super.terminate()
        }
      }
      const add = EventTarget.prototype.addEventListener
      const remove = EventTarget.prototype.removeEventListener
      EventTarget.prototype.addEventListener = function (
        type,
        listener,
        options
      ) {
        if (
          listener &&
          this instanceof HTMLElement &&
          this.getAttribute('role') === 'region' &&
          /^(pointer|wheel)/.test(type)
        ) {
          const listeners = probes.recordings.get(this) ?? new Map()
          listeners.set(
            listener,
            `${type} ${JSON.stringify(options)} ${Math.round(performance.now())} ${new Error().stack}`
          )
          probes.recordings.set(this, listeners)
        }
        add.call(this, type, listener, options)
      }
      EventTarget.prototype.removeEventListener = function (
        type,
        listener,
        options
      ) {
        if (listener) probes.recordings.get(this)?.delete(listener)
        remove.call(this, type, listener, options)
      }
    })

    await page.goto(`/${framework}/basic/`)
    const canvas = page.getByRole('region', { name: 'Graph' }).locator('canvas')
    await expect(canvas).toBeVisible()
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            window.graphspotlightExample?.snapshot().nodes[0]?.position ?? null
        )
      )
      .not.toBeNull()
    const point = await firstNode(page)
    await expect
      .poll(() =>
        page.evaluate(
          (at) => window.graphspotlightExample?.pick(at)?.type,
          point
        )
      )
      .toBe('node')
    await canvas.click({ position: point })
    await expect(page.getByLabel('Selection')).toHaveText('api')

    const zoom = () =>
      page.evaluate(() => window.graphspotlightExample?.getViewport().zoom)
    await page.getByRole('button', { name: 'Go to API' }).click()
    await expect.poll(zoom).toBe(1.5)
    await page.getByRole('button', { name: 'Show all' }).click()
    await expect.poll(zoom).not.toBe(1.5)
    await page.getByRole('button', { name: 'Measure image' }).click()
    await expect(page.getByLabel('Image size')).toHaveText(/\d+ by \d+ pixels/)

    await page.getByRole('button', { name: 'Add queue' }).click()
    await expect
      .poll(() =>
        page.evaluate(
          () => window.graphspotlightExample?.snapshot().nodes.length
        )
      )
      .toBe(6)
    await expect
      .poll(() => page.evaluate(() => window.bindingProbes!.workerStarts))
      .toBeGreaterThanOrEqual(2)

    await page.getByRole('button', { name: 'Unmount graph' }).click()
    await expect(canvas).toHaveCount(0)
    await expect
      .poll(() =>
        page.evaluate(() => {
          const probes = window.bindingProbes!
          return [
            probes.workers.size,
            [...probes.recordings.values()].flatMap((listeners) => [
              ...listeners.values()
            ])
          ]
        })
      )
      .toEqual([0, []])
    await expect(page.getByRole('alert')).toHaveCount(0)
  })
}

// A status text above the graph once wrapped to a new line under the pointer
// and moved the node away before the click. Where it wraps depends on the font.
test('angular graph stays in place under the pointer', async ({ page }) => {
  await page.goto('/angular/basic/')
  const canvas = page.getByRole('region', { name: 'Graph' }).locator('canvas')
  const lastInput = page.getByLabel('Last input')
  // The heading scrolls along, so the distance to it only shows a move.
  const top = () =>
    canvas.evaluate(
      (element) =>
        element.getBoundingClientRect().top -
        document.querySelector('h1')!.getBoundingClientRect().top
    )
  for (let width = 800; width >= 360; width -= 40) {
    await page.setViewportSize({ width, height: 1000 })
    await page.getByRole('heading', { name: 'Angular graph' }).hover()
    await expect(lastInput).not.toContainText('pointer on graph')
    const before = await top()
    await expect(async () => {
      await canvas.hover({ position: await firstNode(page) })
      await expect(lastInput).toContainText('pointer on graph', {
        timeout: 500
      })
    }).toPass()
    expect(await top(), `${width} px`).toBe(before)
  }
})

test('angular building blocks work outside the graph with its engine', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/angular/basic/')
  await expect(page.getByLabel('Binding readiness')).toHaveText('Ready')
  const toggle = page.getByRole('button', {
    name: 'Show or hide building blocks'
  })
  await toggle.click()
  await expect(page.getByLabel('Building blocks')).toHaveText(
    '1 group · group background · collapsible · collapse buttons · a click only selects · makes room after closing · takes the focus · Found services: 1 row · closed by the app: 0 · default fit · 0 pinned · dragging does not pin · dragging keeps the routes · known nodes stay · overview when large · every edge must be valid · labels where they fit · describes itself · built-in drawings · Outside controls: horizontal, top-right · all buttons · padding 36 · Outside overview: 180 by 120, top-left · own appearance · same graph · panel top-left · timeline · times · 2020 to 2024 by 2 · starts at Year 2024 · Outside timeline, 4000 ms · waits for play · Outside legend: 1 section, top-left, Lowest to Highest'
  )
  const controls = page.getByRole('group', { name: 'Outside controls' })
  const zoom = () =>
    page.evaluate(() => window.graphspotlightExample!.getViewport().zoom)
  const before = await zoom()
  await controls.getByRole('button', { name: 'Zoom out' }).click()
  await expect.poll(zoom).toBeLessThan(before)
  const overview = page.getByRole('group', {
    name: 'Outside overview',
    exact: true
  })
  await expect(overview).toBeVisible()

  const time = page
    .getByRole('group', { name: 'Outside timeline' })
    .getByRole('slider', { name: 'Time' })
  const visibleEdges = () =>
    page.evaluate(
      () => window.graphspotlightExample!.viewSnapshot().edges.length
    )
  await expect(time).toHaveAttribute('aria-valuetext', 'Year 2024')
  await expect.poll(visibleEdges).toBe(4)
  await page.getByRole('button', { name: 'Two years back' }).click()
  await expect(time).toHaveAttribute('aria-valuetext', 'Year 2022')
  await expect(page.getByLabel('Timeline state')).toHaveText('2022')
  await expect.poll(visibleEdges).toBe(3)
  await page.getByRole('button', { name: 'Play or pause' }).click()
  await expect(page.getByLabel('Timeline state')).toHaveText('paused at 2024')
  await expect(page.getByLabel('Explore parts')).toHaveText(
    'same graph · Search services at top-left · 5 results, zoom 1.2 · edges and own text · Filter services at top-right · 1 list · closed · hide the rest · Show every service at the bottom · counts filtered nodes · Color services at top-right · 1 field, 2 colors, from #93c5fd · Group services at static, 1 field · Calls at top-right · fields and neighbors · opens groups · menu for Services: 1 entry · 2 steps both ways, fade others · no focus yet · dots {"x":40,"y":20} apart in #64748b, 2 px, 0.5 strong · Arranging the services after 500 ms, with a way out after 5000 ms · Close popover at the bottom · Back to the buttons at the bottom, 1 button · content at 0.25 of a line from zoom 0.5 · own lines from zoom 0.4 · Find a call path at top-left · 4 paths out of 6 steps, 2 ms each · What you did at the top · 20 steps of filter and selection, 0 stored · nothing to go back to · description at bottom-left · Changed services at top-left, after, hide the rest · All services in a table of nodes by Service, zoom 1.5, services.csv · lines from 3 edges, 0 open · Show callers 5 at a time, buttons none · Ask about services at bottom-right, 1 question, zoom 1.4 · Find call patterns at bottom-left, 1 shape, 1 field, 1 chosen, 50 places · Service notes at bottom-left, 0 of 1 type by Ana, open and newest first · Service views at bottom-left, 0 at first, none now · Service layout at top-right, 2 layouts, original, not moving, 0 changes · Calls by year by events from Year 2020'
  )
  await page.getByRole('button', { name: 'Find a node' }).click()
  await page.keyboard.type('mail')
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('Explored')).toHaveText('Found a node')
  await page.getByRole('button', { name: 'Mail on or off' }).click()
  await expect(page.getByLabel('Explored')).toHaveText('Details closed')

  await page.getByRole('button', { name: 'API', exact: true }).click()
  await expect(page.getByLabel('Closed branch')).toHaveText('api')
  // The nodes move to new places, and a click on the way there can miss.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const engine = window.graphspotlightExample!
        return (
          engine.viewSnapshot().nodes.length === 2 &&
          engine.getDiagnostics().runtime.activeLayouts === 0
        )
      })
    )
    .toBe(true)
  await page.getByRole('button', { name: /^API \+\d+$/ }).click()
  await expect(page.getByLabel('Closed branch')).toHaveText('None')
  await page.getByRole('button', { name: 'Backend', exact: true }).click()
  await expect(page.getByLabel('Closed group')).toHaveText('backend')

  await toggle.click()
  await expect(controls).toHaveCount(0)
  await expect(overview).toHaveCount(0)
  await page.getByRole('button', { name: 'Inspect Angular ownership' }).click()
  await expect(page.getByLabel('Angular ownership')).toHaveText(
    'graphspotlight-graph · standalone · compiled graph mounted · 37 compiled building blocks · direct construction requires Angular injection'
  )
  expect(errors).toEqual([])
})

test('svelte places a node when its filter is removed', async ({ page }) => {
  await page.goto('/svelte/basic/')
  const queue = () =>
    page.evaluate(() => {
      const nodes = window.graphspotlightExample?.snapshot().nodes
      const node = nodes?.find(({ id }) => id === 'queue')
      return node && (node.position === null ? 'unplaced' : 'placed')
    })
  await page.getByLabel('Hide queue').check()
  await page.getByRole('button', { name: 'Add queue' }).click()
  await expect.poll(queue).toBe('unplaced')
  await page.getByLabel('Hide queue').uncheck()
  await expect.poll(queue).toBe('placed')
})
