import { fileURLToPath } from 'node:url'
import { createServer as createHttpServer } from 'node:http'
import { test, expect } from '@playwright/test'
import { createServer, type ViteDevServer } from 'vite'
import { budgets, lifecycleCycles } from './fixtures/quality/contract.js'
import type {} from './fixtures/quality/main.js'

let server: ViteDevServer
let origin: string

test.beforeAll(async () => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  server = await createServer({
    root,
    configFile: fileURLToPath(new URL('../vite.config.ts', import.meta.url)),
    logLevel: 'error',
    server: { host: '127.0.0.1', port: 4191 }
  })
  await server.listen()
  const address = server.httpServer?.address()
  if (!address || typeof address === 'string')
    throw new Error('Geo fixture has no port')
  origin = `http://127.0.0.1:${address.port}`
})
test.afterAll(() => server?.close())

const solidImage = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAGUlEQVR4nGNU2JnGQApgIkn1qIZRDUNKAwACeAFflqhK3gAAAABJRU5ErkJggg==',
  'base64'
)

test('keeps export blocked after moving a failed image source until a successful style reload', async ({
  page
}, testInfo) => {
  const requests: string[] = []
  await page.route(/\/(?:missing-)?export-image\.png$/, (route) => {
    const { pathname } = new URL(route.request().url())
    const filename = pathname.split('/').at(-1)!
    requests.push(filename)
    return filename === 'missing-export-image.png'
      ? route.fulfill({ status: 404, body: 'Image not found' })
      : route.fulfill({ contentType: 'image/png', body: solidImage })
  })
  await page.goto(`${origin}/tests/fixtures/quality/`)
  const result = await page.evaluate(() => window.runImageSourceExport())
  await testInfo.attach('map-image-source-export.json', {
    body: JSON.stringify({ ...result, requests }, null, 2),
    contentType: 'application/json'
  })
  expect(result.nativeError).toContain('404')
  expect(result.coordinateEvents).toEqual(['content'])
  expect(requests).toEqual([
    'export-image.png',
    'missing-export-image.png',
    'export-image.png'
  ])
  const blocked = {
    capability: {
      status: 'unavailable',
      reason: 'not-ready',
      detail: 'source-error'
    },
    error: 'geo-export-map-error'
  }
  expect(result.failed).toEqual(blocked)
  expect(result.moved).toEqual(blocked)
  expect(result.replacedSource).toBe(true)
  for (const successful of [result.healthy, result.recovered])
    expect(successful).toMatchObject({
      capability: { status: 'available' },
      kind: 'composite',
      pixel: [32, 185, 102, 255]
    })
})

const zeroOwned = {
  mapListeners: 0,
  engineListeners: 0,
  domListeners: 0,
  observers: 0,
  roots: 0,
  pendingFrames: 0
}

for (const scenario of ['failed', 'healthy', 'legacy', 'unknown'] as const)
  test(`composite export host readiness: ${scenario} before attach`, async ({
    page
  }, testInfo) => {
    const requests: string[] = []
    const images = createHttpServer((request, response) => {
      const path = request.url ?? ''
      requests.push(path)
      if (path === '/allowed.png')
        response.setHeader('Access-Control-Allow-Origin', origin)
      response.setHeader('Content-Type', 'image/png')
      response.setHeader('Cache-Control', 'no-store')
      response.end(solidImage)
    })
    try {
      await new Promise<void>((resolve, reject) => {
        images.once('error', reject)
        images.listen(0, '127.0.0.1', resolve)
      })
      const address = images.address()
      if (!address || typeof address === 'string')
        throw new Error('Image fixture has no port')
      const imageOrigin = `http://127.0.0.1:${address.port}`
      await page.goto(`${origin}/tests/fixtures/quality/`)
      const result = await page.evaluate(
        ({ scenario, imageOrigin }) =>
          window.runImageSourceReadiness(
            scenario,
            `${imageOrigin}/allowed.png`,
            `${imageOrigin}/blocked.png`
          ),
        { scenario, imageOrigin }
      )
      await testInfo.attach(`map-source-readiness-${scenario}.json`, {
        body: JSON.stringify({ ...result, requests }, null, 2),
        contentType: 'application/json'
      })
      const healthy = { kind: 'composite', pixel: [32, 185, 102, 255] }
      const observedFailure = scenario === 'failed' || scenario === 'legacy'
      expect(result.beforeAttach).toEqual({
        readiness: observedFailure
          ? 'failed'
          : scenario === 'unknown'
            ? 'unknown'
            : 'ready',
        observedErrors: Number(observedFailure),
        nativeLoaded: true
      })
      if (scenario === 'failed') {
        expect(result.initial.result).toEqual({
          capability: {
            status: 'unavailable',
            reason: 'not-ready',
            detail: 'source-error'
          },
          error: 'geo-export-map-error'
        })
      } else if (scenario === 'healthy') {
        expect(result.initial.result).toMatchObject(healthy)
      } else if (scenario === 'legacy') {
        expect(result.initial.result).toMatchObject({
          kind: 'composite',
          pixel: [235, 238, 218, 255]
        })
      } else {
        expect(result.initial.result).toEqual({
          capability: {
            status: 'unavailable',
            reason: 'not-ready',
            detail: 'source-readiness-unknown'
          },
          error: 'geo-export-source-readiness-unknown'
        })
      }
      if (scenario === 'failed' || scenario === 'unknown') {
        expect(result.recovery).toMatchObject({
          replacedSource: true,
          capture: { result: healthy }
        })
        expect(result.recovery?.capture.after).toEqual(
          result.recovery?.capture.before
        )
      }
      expect(result.initial.before).toMatchObject({
        sameCanvas: true,
        pixelRatio: 1,
        selected: ['control']
      })
      expect(result.initial.after).toEqual(result.initial.before)
      expect(result.cleanup).toEqual({ resources: zeroOwned, children: 0 })
      expect(result.detached).toMatchObject({
        readiness: 'unknown',
        errorsAtCleanup: Number(observedFailure),
        observedErrors: Number(observedFailure)
      })
      expect(result.detached.nativeError).toContain('blocked.png')
      expect(requests).toEqual(
        scenario === 'failed' || scenario === 'unknown'
          ? ['/blocked.png', '/allowed.png', '/blocked.png']
          : [observedFailure ? '/blocked.png' : '/allowed.png', '/blocked.png']
      )
    } finally {
      images.close()
      images.closeAllConnections()
    }
  })

function median(values: readonly number[]): number {
  if (!values.every(Number.isFinite)) throw new Error('Nonfinite geo timing')
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]
}

for (const dpr of [1, 2])
  test.describe(`local Geo DPR ${dpr}`, () => {
    test.use({ deviceScaleFactor: dpr })
    test('publishes current pixels, picks and resources within the scoped budgets', async ({
      page
    }, testInfo) => {
      const remote: string[] = []
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.route('**/*', (route) => {
        const url = route.request().url()
        if (new URL(url).origin === origin) return route.continue()
        remote.push(url)
        return route.abort()
      })
      await page.goto(`${origin}/tests/fixtures/quality/`)
      const result = await page.evaluate(
        (loops) => window.runGeoQuality(loops),
        dpr === 1
      )
      await testInfo.attach(`geo-quality-dpr${dpr}.json`, {
        body: JSON.stringify({ budgets, ...result }, null, 2),
        contentType: 'application/json'
      })
      expect(result.device.mapVersion).toBe('6.19.0')
      expect(result.device.dpr).toBe(dpr)
      expect(result.initialization).toBeLessThanOrEqual(budgets.initialization)
      for (const phase of [
        'mapFrame',
        'projection',
        'graphDraw',
        'picking'
      ] as const)
        expect(
          median(result.samples.map((sample) => sample[phase])),
          phase
        ).toBeLessThanOrEqual(budgets[phase])
      for (const sample of result.samples) {
        expect(sample.mapFrame).toBeGreaterThan(0)
        expect(sample.projectedPoints).toBeGreaterThanOrEqual(3)
        expect(sample.edge).toBe('across')
        expect(sample.endpoints).toEqual([
          { longitude: 179, latitude: 0 },
          { longitude: -179, latitude: 0 }
        ])
      }
      expect(result.zoom.projected.x).toBeCloseTo(result.zoom.native.x, 5)
      expect(result.zoom.projected.y).toBeCloseTo(result.zoom.native.y, 5)
      expect(result.zoom.selected).toBe('control')
      expect(result.zoom.color).toEqual([147, 37, 76, 255])
      expect(result.races.stalePick).toBeNull()
      expect(result.races.filtered).toBe('canvas')
      expect(result.races.after.style).toBeGreaterThan(
        result.races.before.style
      )
      expect(result.races.after.source).toBe(result.races.sourceVersion)
      expect(result.races.after.source).toBeGreaterThan(
        result.races.before.source
      )
      expect(result.races.after.view).toBe(result.races.viewVersion)
      expect(result.races.after.view).not.toBe(result.races.before.view)
      expect(result.races.remainedGeographic).toEqual({
        longitude: 179,
        latitude: 0
      })
      expect(result.clustering).toMatchObject({
        members: ['east', 'west'],
        anchor: { longitude: -180, latitude: 0 },
        acrossWorldGroups: 0
      })
      expect(result.clustering.id).toBeTruthy()
      expect(result.clustering.center.x).toBeCloseTo(
        result.clustering.projectedMean.x,
        5
      )
      expect(result.clustering.center.y).toBeCloseTo(
        result.clustering.projectedMean.y,
        5
      )
      expect(result.initialDisposed).toEqual({
        children: 0,
        resources: zeroOwned
      })
      expect(result.beforeLoops.workers).toBeGreaterThan(0)
      expect(result.beforeLoops.frames).toBe(0)
      expect(result.lifecycles).toHaveLength(dpr === 1 ? lifecycleCycles : 0)
      for (const cycle of result.lifecycles) {
        expect(cycle.disabled.mapListeners).toBe(0)
        expect(cycle.disabled.domListeners).toBe(0)
        expect(cycle.retired).toEqual({ children: 0, resources: zeroOwned })
        expect(cycle.browser).toEqual(result.beforeLoops)
      }
      expect(result.afterNativeRemoval).toEqual({ workers: 0, frames: 0 })
      expect(remote).toEqual([])
      expect(errors).toEqual([])
    })
  })

test.describe('reentrant location groups', () => {
  test.use({ hasTouch: true })

  test('refreshes the focused list after a tap and a reentrant filter on selection', async ({
    page
  }) => {
    await page.goto(`${origin}/tests/fixtures/quality/`)
    await page.evaluate(async () => {
      window.reentrantClusters =
        await window.mountReentrantClusters('selection')
    })
    const groups = page.getByRole('region', { name: 'Map location groups' })
    const initial = await page.evaluate(() => window.reentrantClusters.read())
    expect(initial.members).toEqual(['control', 'east', 'west'])
    await page.locator('.maplibregl-canvas').tap({ position: initial.marker! })
    await expect(
      groups.getByRole('button', { name: 'Select location "control"' })
    ).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(
      groups.getByRole('button', { name: 'Select location "east"' })
    ).toBeFocused()
    await page.keyboard.press('Enter')

    await expect
      .poll(() => page.evaluate(() => window.reentrantClusters.read()))
      .toMatchObject({
        status: 'ready',
        nestedMembers: ['control', 'east'],
        members: ['control', 'east'],
        selected: ['east']
      })
    await expect(groups).toHaveAttribute('aria-busy', 'false')
    const updated = groups.getByRole('button', {
      name: 'Open group of 2: "control"'
    })
    await expect(updated).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(
      groups.getByRole('button', { name: 'Select location "east"' })
    ).toBeVisible()
    await expect(
      groups.getByRole('button', { name: 'Select location "west"' })
    ).toHaveCount(0)
    expect(
      await page.evaluate(() => window.reentrantClusters.dispose())
    ).toEqual({
      resources: zeroOwned,
      children: 0
    })
    await expect(groups).toHaveCount(0)
  })

  test('publishes keyboard buttons for a dateline group on its first reentrant frame', async ({
    page
  }) => {
    await page.goto(`${origin}/tests/fixtures/quality/`)
    await page.evaluate(async () => {
      window.reentrantClusters = await window.mountReentrantClusters('dateline')
    })
    const groups = page.getByRole('region', { name: 'Map location groups' })
    await expect(groups.getByRole('button')).toHaveCount(0)
    await page.evaluate(() => window.reentrantClusters.showDateline())
    await expect
      .poll(() => page.evaluate(() => window.reentrantClusters.read()))
      .toMatchObject({
        status: 'ready',
        nestedMembers: ['control', 'east'],
        members: ['control', 'east']
      })
    await expect(groups).toHaveAttribute('aria-busy', 'false')
    const group = groups.getByRole('button', {
      name: 'Open group of 2: "control"'
    })
    await expect(group).toBeVisible()
    await group.press('Enter')
    await expect(
      groups.getByRole('button', { name: 'Select location "control"' })
    ).toBeFocused()
    expect(
      await page.evaluate(() => window.reentrantClusters.dispose())
    ).toEqual({
      resources: zeroOwned,
      children: 0
    })
  })
})

const budgetCases = [
  { count: 31, source: 'public', expected: 'ready' },
  { count: 32, source: 'public', expected: 'error' },
  { count: 64, source: 'public', expected: 'error' },
  { count: 'persistent', source: 'public', expected: 'error' },
  { count: 'persistent', source: 'native', expected: 'error' },
  { count: 'persistent', source: 'native', expected: 'disposed' }
] as const

for (const { count, source, expected } of budgetCases) {
  test(`observer budget settles ${source} publication with ${count} as ${expected}`, async ({
    page
  }) => {
    await page.goto(`${origin}/tests/fixtures/quality/`)
    await page.evaluate(async (value) => {
      window.observerBudget = await window.mountObserverBudget(value)
    }, count)
    const groups = page.getByRole('region', { name: 'Map location groups' })
    await groups
      .getByRole('button', { name: 'Open group of 2: "control"' })
      .focus()
    const result = await page.evaluate(
      ({ source, retire }) => window.observerBudget.run(source, retire),
      { source, retire: expected === 'disposed' }
    )
    expect(result).toMatchObject({
      state: expected,
      reason: expected === 'error' ? 'observer-notification-budget' : expected,
      delivered: expected,
      thrown:
        source === 'public' && expected === 'error'
          ? 'AggregateError'
          : undefined,
      callsAfterRemoval: 0
    })
    expect(result.turns).toBe(expected === 'ready' ? 31 : 32)
    expect(result.deliveredRevision).toBe(result.currentRevision)
    await expect(groups).toHaveAttribute('aria-busy', 'false')
    if (expected === 'ready') {
      const current = groups.getByRole('button', {
        name: 'Open group of 3: "control"'
      })
      await expect(current).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(
        groups.getByRole('button', { name: 'Select location "west"' })
      ).toBeVisible()
    } else {
      expect(result.currentRevision).toBeNull()
      expect(result.mapListeners).toBe(0)
      await expect(groups).toBeFocused()
      await expect(groups.getByRole('button')).toHaveCount(0)
      if (expected === 'error') {
        await expect(groups.getByRole('status')).toHaveText(
          'Map location groups are unavailable.'
        )
      }
    }
    if (count === 32) {
      await page.evaluate(() => window.observerBudget.recover())
      await expect(
        groups.getByRole('button', { name: 'Open group of 3: "control"' })
      ).toBeVisible()
    }
    expect(await page.evaluate(() => window.observerBudget.dispose())).toEqual({
      resources: zeroOwned,
      children: 0
    })
  })
}
