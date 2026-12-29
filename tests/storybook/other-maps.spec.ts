import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'
import { build } from 'esbuild'
import type { MapAdapter } from '@graphspotlight/adapter-maplibre/map'

// Runs the examples in examples/geo-maplibre/other-maps with the real map libraries.
const root = new URL('../../', import.meta.url)
const file = (path: string) => fileURLToPath(new URL(path, root))

declare global {
  interface Window {
    example: { adapter: MapAdapter }
    map: {
      project(point: [number, number]): { x: number; y: number }
      setBearing(bearing: number): void
      remove(): void
      getViewports(): { project(point: [number, number]): [number, number] }[]
      setProps(props: object): void
    }
  }
}

async function open(page: Page, library: string) {
  const folder = `examples/geo-maplibre/other-maps/${library}/`
  const { outputFiles } = await build({
    entryPoints: [file(folder + 'main.ts')],
    bundle: true,
    write: false,
    format: 'esm',
    outdir: file('dist/other-maps'),
    tsconfigRaw: {},
    alias: {
      '@graphspotlight/engine': file('packages/engine/dist/index.js'),
      '@graphspotlight/adapter-maplibre': file('packages/adapter-maplibre/dist')
    }
  })
  const html = (await readFile(file(folder + 'index.html'), 'utf8'))
    .replace('./main.ts', 'main.js')
    .replace('</head>', '<link rel="stylesheet" href="main.css" /></head>')
  await page.route(`**/other-maps/${library}/*`, (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop()
    const output = outputFiles.find(({ path }) => name && path.endsWith(name))
    return route.fulfill({
      contentType: name?.endsWith('.js')
        ? 'text/javascript'
        : name?.endsWith('.css')
          ? 'text/css'
          : 'text/html',
      body: output?.text ?? html
    })
  })
  await page.goto(`/other-maps/${library}/`)
  await ready(page)
}
const state = (page: Page) =>
  page.evaluate(() => {
    const { status, reason } = window.example.adapter.getState()
    return `${status} ${reason}`
  })
const ready = (page: Page) => expect.poll(() => state(page)).toBe('ready ready')

/** Where the graph and the map itself draw a place, in pixels of the map. */
const place = (page: Page, longitude: number, latitude: number) =>
  page.evaluate(
    ([longitude, latitude]) => {
      const { adapter } = window.example
      const graph = adapter.projectGeo({ longitude, latitude })
      const deck = window.map
        .getViewports?.()[0]
        ?.project([longitude, latitude])
      const map = deck
        ? { x: deck[0], y: deck[1] }
        : window.map.project([longitude, latitude])
      return { graph, map }
    },
    [longitude, latitude] as const
  )

for (const library of ['mapbox', 'deckgl'])
  test(`other maps: a graph follows ${library}`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await open(page, library)
    const map = page.locator('#map')
    const status = page.locator('#status')

    const before = (await place(page, 36.82, -1.29)).graph
    await map.click({ position: before })
    await expect(status).toHaveText('Office: Nairobi')

    // Drag the map. The graph goes along and still answers clicks.
    const box = (await map.boundingBox())!
    await page.mouse.move(box.x + 400, box.y + 400)
    await page.mouse.down()
    await page.mouse.move(box.x + 300, box.y + 360, { steps: 8 })
    await page.mouse.up()
    await expect
      .poll(async () => {
        if ((await state(page)) !== 'ready ready') return 0
        return (await place(page, 36.82, -1.29)).graph.x - before.x
      })
      .toBeLessThan(-80)
    await page.waitForTimeout(500)
    await ready(page)
    const after = await place(page, 36.82, -1.29)
    expect(after.graph.x).toBeCloseTo(after.map.x, 1)
    expect(after.graph.y).toBeCloseTo(after.map.y, 1)
    await map.click({ position: { x: 20, y: 500 } })
    await expect(status).toHaveText('Select an office or a line.')
    await map.click({ position: after.graph })
    await expect(status).toHaveText('Office: Nairobi')

    // The short way from Tokyo to San Francisco crosses the date line.
    await page.mouse.move(5, 5)
    await ready(page)
    await page.locator('#pacific').click()
    await page.waitForTimeout(700)
    await ready(page)
    const tokyo = (await place(page, 139.69, 35.69)).graph
    const francisco = (await place(page, -122.42, 37.77)).graph
    expect(francisco.x - tokyo.x).toBeGreaterThan(200)
    expect(francisco.x).toBeLessThan(box.width)
    await map.click({
      position: {
        x: (tokyo.x + francisco.x) / 2,
        y: (tokyo.y + francisco.y) / 2
      }
    })
    await expect(status).toHaveText('Line: San Francisco to Tokyo')

    // A turned map would show the graph in the wrong place.
    const turn = (bearing: number) =>
      page.evaluate((bearing) => {
        if (window.map.setBearing) window.map.setBearing(bearing)
        else
          window.map.setProps({
            initialViewState: { longitude: 10, latitude: 35, zoom: 1, bearing }
          })
      }, bearing)
    await turn(30)
    await expect.poll(() => state(page)).toMatch(/^suspended/)
    await turn(0)
    await ready(page)

    expect(errors).toEqual([])
  })

test('other maps: removing the map takes the graph away', async ({ page }) => {
  await open(page, 'mapbox')
  await page.evaluate(() => window.map.remove())
  expect(await state(page)).toMatch(/^detached/)
  await expect(page.locator('.graph-overlay canvas')).toHaveCount(0)
})
