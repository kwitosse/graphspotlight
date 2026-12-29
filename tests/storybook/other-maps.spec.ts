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
      latLngToContainerPoint(point: [number, number]): { x: number; y: number }
      getPane(name: string): HTMLElement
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
    loader: { '.png': 'dataurl' },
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
    async ([longitude, latitude]) => {
      const { adapter } = window.example
      // A map that still glides has no current frame for a moment.
      const current = () => {
        try {
          return adapter.projectGeo({ longitude, latitude })
        } catch {
          return undefined
        }
      }
      let graph = current()
      while (!graph) {
        await new Promise(requestAnimationFrame)
        graph = current()
      }
      const deck = window.map
        .getViewports?.()[0]
        ?.project([longitude, latitude])
      const map = deck
        ? { x: deck[0], y: deck[1] }
        : window.map.latLngToContainerPoint
          ? window.map.latLngToContainerPoint([latitude, longitude])
          : window.map.project([longitude, latitude])
      return { graph, map }
    },
    [longitude, latitude] as const
  )

for (const library of ['leaflet', 'mapbox', 'deckgl'])
  // Mapbox and deck.gl draw with WebGL.
  test(
    `other maps: a graph follows ${library}`,
    { tag: library === 'leaflet' ? [] : '@webgl' },
    async ({ page }) => {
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
      // Leaflet answers in whole pixels.
      const tolerance = library === 'leaflet' ? 0.51 : 0.05
      expect(Math.abs(after.graph.x - after.map.x)).toBeLessThan(tolerance)
      expect(Math.abs(after.graph.y - after.map.y)).toBeLessThan(tolerance)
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

      // Leaflet has no turned maps.
      if (library === 'leaflet') return expect(errors).toEqual([])

      // A turned map would show the graph in the wrong place.
      const turn = (bearing: number) =>
        page.evaluate((bearing) => {
          if (window.map.setBearing) window.map.setBearing(bearing)
          else
            window.map.setProps({
              initialViewState: {
                longitude: 10,
                latitude: 35,
                zoom: 1,
                bearing
              }
            })
        }, bearing)
      await turn(30)
      await expect.poll(() => state(page)).toMatch(/^suspended/)
      await turn(0)
      await ready(page)

      expect(errors).toEqual([])
    }
  )

test(
  'other maps: removing the map takes the graph away',
  { tag: '@webgl' },
  async ({ page }) => {
    await open(page, 'mapbox')
    await page.evaluate(() => window.map.remove())
    expect(await state(page)).toMatch(/^detached/)
    await expect(page.locator('.graph-overlay canvas')).toHaveCount(0)
  }
)

test('other maps: the graph stays on its place while Leaflet zooms', async ({
  page
}) => {
  await open(page, 'leaflet')
  // Leaflet moves its own layers with CSS. The land is one of them, so its size
  // on screen tells how far the browser is with the zoom.
  const frames = await page.evaluate(async () => {
    const { adapter } = window.example
    const land = window.map.getPane('overlayPane').querySelector('svg, canvas')!
    const width = () => land.getBoundingClientRect().width
    const distance = () => {
      const start = adapter.projectGeo({ longitude: 0, latitude: 0 })
      const end = adapter.projectGeo({ longitude: 20, latitude: 0 })
      return end.x - start.x
    }
    const start = { land: width(), graph: distance() }
    const frames: { before: number; land: number; graph: number }[] = []
    let before = 1
    document.querySelector<HTMLElement>('.leaflet-control-zoom-in')!.click()
    for (let frame = 0; frame < 200; frame++) {
      // Wait for every callback of a frame. The animation stands still until the next.
      await new Promise((resolve) =>
        requestAnimationFrame(() => setTimeout(resolve))
      )
      let graph: number
      try {
        graph = distance() / start.graph
      } catch {
        // Leaflet announced the zoom in this frame and moves from the next one on.
        continue
      }
      if (graph > 1.99) break
      const land = width() / start.land
      frames.push({ before, land, graph })
      before = land
    }
    return frames
  })
  const between = frames.filter(({ graph }) => graph > 1.05 && graph < 1.95)
  // WebKit without a GPU shows only a few frames.
  expect(between.length).toBeGreaterThan(0)
  // WebKit can go on with the animation between the frame and this check.
  for (const { before, land, graph } of between) {
    expect(graph).toBeGreaterThan(before - 0.0005)
    expect(graph).toBeLessThan(land + 0.0005)
  }
  await ready(page)
})
