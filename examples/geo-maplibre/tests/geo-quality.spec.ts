import { fileURLToPath } from 'node:url'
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

const zeroOwned = {
  mapListeners: 0,
  engineListeners: 0,
  domListeners: 0,
  observers: 0,
  roots: 0,
  pendingFrames: 0
}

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
