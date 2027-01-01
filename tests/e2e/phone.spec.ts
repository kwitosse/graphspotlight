import { devices, expect, test, type Page } from '@playwright/test'
import { closeServers, read, serve } from './support/servers'

const { userAgent, viewport, deviceScaleFactor } = devices['iPhone 13']
test.skip(
  ({ browserName }) => browserName === 'firefox',
  'Firefox does not emulate a phone.'
)
test.use({
  userAgent,
  viewport,
  deviceScaleFactor,
  isMobile: true,
  hasTouch: true
})
test.afterEach(closeServers)

/** Two small nodes with an edge between them, and nothing else close. */
async function openGraph(page: Page): Promise<void> {
  const html = `<!doctype html>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>body { margin: 0 } #graph { height: 400px } #rest { height: 2000px }</style>
<div id="graph"></div><div id="rest"></div>
<script type="module">
  import * as lib from '/lib.js'
  const small = { attributes: { [lib.GRAPHORA_STYLE_ATTRIBUTE]: { radius: 4 } } }
  const renderer = new lib.CanvasGraphRenderer()
  const engine = lib.createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', position: { x: -80, y: 0 }, ...small },
        { id: 'b', position: { x: 80, y: 0 }, ...small }
      ],
      edges: [{ id: 'ab', source: 'a', target: 'b' }]
    },
    renderer
  })
  const surface = document.querySelector('#graph')
  engine.mount(surface)
  engine.setViewport({ ...engine.getViewport(), center: { x: 0, y: 0 }, zoom: 1 })
  window.picked = []
  const name = (pick) => pick?.nodeId ?? pick?.edgeId ?? pick?.type
  lib.attachGraphInput(surface, engine, renderer, {
    onClick: (pick) => window.picked.push(name(pick)),
    onLongPress: (pick) => window.picked.push('held ' + name(pick))
  })
  window.view = () => {
    const { center, zoom } = engine.getViewport()
    return { x: center.x, y: center.y, zoom }
  }
  document.body.dataset.ready = ''
</script>`
  await page.goto(
    await serve({
      '/': html,
      '/lib.js': await read('packages/standalone/dist/graphspotlight.js')
    })
  )
  await expect(page.locator('body')).toHaveAttribute('data-ready', '')
}

type Shown = {
  picked: string[]
  view(): { x: number; y: number; zoom: number }
}
const picked = (page: Page) =>
  page.evaluate(() => (window as unknown as Shown).picked.splice(0))
const view = (page: Page) =>
  page.evaluate(() => (window as unknown as Shown).view())

/** The middle of the graph on the page. Node a is 80 pixels to its left. */
const middle = { x: viewport.width / 2, y: 200 }

/**
 * Fingers as pointer events, because only Chromium can send real movements of
 * several fingers from a test.
 */
const finger = (page: Page, id: number, type: string, x: number, y: number) =>
  page.evaluate(
    ([id, type, x, y]) => {
      const surface = document.querySelector('#graph')!
      // The browser keeps no pointer that a test has made up.
      surface.setPointerCapture = () => {}
      surface.dispatchEvent(
        new PointerEvent(type, {
          pointerId: id,
          pointerType: 'touch',
          isPrimary: id === 11,
          button: type === 'pointermove' ? -1 : 0,
          buttons: type === 'pointerup' ? 0 : 1,
          clientX: x,
          clientY: y,
          bubbles: true,
          cancelable: true
        })
      )
    },
    [id, type, x, y] as const
  )

test('a tap beside a small node selects it', async ({ page }) => {
  await openGraph(page)
  const { x, y } = middle
  for (const [left, top, expected] of [
    [-80, 0, 'a'],
    [-92, 8, 'a'],
    [-80, -18, 'a'],
    // Right beside the node, and still on its edge.
    [-69, 0, 'a'],
    [68, 2, 'b'],
    [0, 0, 'ab'],
    [0, 14, 'ab'],
    [0, 60, 'canvas']
  ] as const) {
    await page.touchscreen.tap(x + left, y + top)
    await expect.poll(() => picked(page), `${left}, ${top}`).toEqual([expected])
  }
})

test('a finger may tremble during a tap', async ({ page }) => {
  await openGraph(page)
  const x = middle.x - 80
  const { y } = middle
  await finger(page, 11, 'pointerdown', x, y)
  await finger(page, 11, 'pointermove', x + 5, y + 5)
  await finger(page, 11, 'pointerup', x + 5, y + 5)
  expect(await picked(page)).toEqual(['a'])
  expect(await view(page)).toEqual({ x: 0, y: 0, zoom: 1 })
})

test('a long press beside a small node reports the node', async ({ page }) => {
  await openGraph(page)
  const x = middle.x - 94
  await finger(page, 11, 'pointerdown', x, middle.y)
  await expect.poll(() => picked(page)).toEqual(['held a'])
  await finger(page, 11, 'pointerup', x, middle.y)
  expect(await picked(page)).toEqual([])
})

test('two fingers zoom the graph, and the last one moves it on', async ({
  page
}) => {
  await openGraph(page)
  const { x } = middle
  const y = middle.y + 100
  await finger(page, 11, 'pointerdown', x - 40, y)
  await finger(page, 12, 'pointerdown', x + 40, y)
  await finger(page, 11, 'pointermove', x - 80, y)
  await finger(page, 12, 'pointermove', x + 80, y)
  const zoomed = await view(page)
  expect(zoomed.zoom).toBeCloseTo(2)
  await finger(page, 11, 'pointerup', x - 80, y)
  await finger(page, 12, 'pointermove', x + 40, y)
  await finger(page, 12, 'pointerup', x + 40, y)
  const moved = await view(page)
  expect(moved.zoom).toBeCloseTo(2)
  expect(moved.x - zoomed.x).toBeCloseTo(20)
  expect(await picked(page)).toEqual([])
  expect(await page.evaluate(() => [scrollY, visualViewport!.scale])).toEqual([
    0, 1
  ])
})

const fields =
  'select, textarea, input:not([type=checkbox], [type=radio], [type=range], [type=color], [type=file])'

// An iPhone zooms into the page when a field with smaller text gets the focus.
test('fields are large enough that a phone does not zoom into them', async ({
  page
}) => {
  for (const path of [
    '/',
    '/gallery/',
    '/playground/',
    '/templates/',
    '/vanilla/first-graph/',
    '/react/explorer/',
    '/react/saved-queries/',
    '/react/dbt-lineage/',
    '/vanilla/csv-import/'
  ]) {
    await page.goto(path)
    await expect(page.locator(fields).first()).toBeAttached()
    const small = await page
      .locator(fields)
      .evaluateAll((all) =>
        all
          .filter((field) => parseFloat(getComputedStyle(field).fontSize) < 16)
          .map((field) => field.outerHTML.slice(0, 80))
      )
    expect(small, path).toEqual([])
    expect(
      await page.evaluate(() => {
        const { scrollWidth, clientWidth } = document.documentElement
        return scrollWidth - clientWidth
      }),
      path
    ).toBe(0)
  }
})
