import { expect, test, type Page } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { createServer as createNetServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { createServer, type ViteDevServer } from 'vite'

// LAY-15 (#103). A test-only fixture page runs the shared service-map sequence
// (tests/fixtures/service-map-sequence.ts) with a real Canvas renderer, real
// Canvas label metrics and the package-owned browser Worker. It is served by a
// local Vite server against the built packages, not by the public site.

const MODES = ['full', 'local', 'new-only'] as const
const PINS = ['gateway', 'db', 'queue', 'worker']
const STEPS_AFTER_GROWTH = [
  'card-grown',
  'group-closed',
  'group-opened',
  'service-filtered',
  'filter-cleared'
]

let server: ViteDevServer
let origin = ''
test.beforeAll(async () => {
  test.skip(
    Boolean(process.env.GRAPHORA_BASE_URL),
    'The fixture page is served from local built packages, not the deployed site.'
  )
  // Vite treats port 0 as its default port, so reserve a free one first.
  const port = await new Promise<number>((resolve, reject) => {
    const probe = createNetServer()
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address()
      probe.close(() =>
        typeof address === 'object' && address
          ? resolve(address.port)
          : reject(new Error('Missing free port.'))
      )
    })
  })
  server = await createServer({
    configFile: fileURLToPath(
      new URL('../../examples/vanilla/vite.config.ts', import.meta.url)
    ),
    root: fileURLToPath(new URL('./fixtures/layout-sequence', import.meta.url)),
    mode: 'development',
    logLevel: 'error',
    server: { host: '127.0.0.1', port, strictPort: false }
  })
  await server.listen()
  const address = server.httpServer!.address()
  if (!address || typeof address === 'string')
    throw new Error('Missing local fixture port.')
  origin = `http://127.0.0.1:${address.port}`
})
test.afterAll(async () => {
  await server?.close()
})

async function open(page: Page, zoom = 1) {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('response', (response) => {
    if (response.status() >= 400 && !response.url().endsWith('/favicon.ico'))
      errors.push(`${response.status()} ${response.url()}`)
  })
  await page.goto(`${origin}/?zoom=${zoom}`)
  await expect(page.getByRole('status')).toHaveText('Ready')
  return errors
}

interface Inspection {
  step: string
  labelPick?: string | null
  routePick?: string | null
  pngRouteIsEdge?: boolean
  pngStraightIsEdge?: boolean
  svgHasGatewayLabel?: boolean
  svgRouteStrokes?: number
  svgStraightStrokes?: number
}
interface Step {
  step: string
  pins: Record<string, { x: number; y: number }>
  camera: unknown
  visibleNodeIds: string[]
  fallbackEdgeKeys: string[]
  fallbackLabelIds: string[]
  routes: { key: string; status: string | null }[]
}

for (const mode of MODES)
  test(`draws, picks and exports the repaired service-map route in ${mode} mode`, async ({
    page
  }) => {
    const errors = await open(page)
    const { evidence, inspections } = (await page.evaluate(
      (value) => window.layoutSequence.runScenario(value),
      mode
    )) as unknown as {
      evidence: {
        componentsBefore: number
        componentsAfter: number
        steps: Step[]
      }
      inspections: Inspection[]
    }
    expect(evidence.componentsBefore).toBe(2)
    expect(evidence.componentsAfter).toBe(1)
    const initial = evidence.steps[0]
    for (const step of evidence.steps) {
      expect(step.pins, step.step).toEqual(initial.pins)
      expect(step.camera, step.step).toEqual(initial.camera)
      expect(step.fallbackEdgeKeys, step.step).toEqual([])
      expect(step.fallbackLabelIds, step.step).toEqual([])
    }
    expect(Object.keys(initial.pins)).toEqual(PINS)
    const inspection = (name: string) =>
      inspections.find((item) => item.step === name)!

    // Before growth the straight route is drawn, picked and exported.
    const loaded = inspection('service-loaded')
    expect(loaded.pngStraightIsEdge).toBe(true)
    expect(loaded.svgStraightStrokes).toBeGreaterThan(0)

    for (const name of STEPS_AFTER_GROWTH) {
      const item = inspection(name)
      // Canvas, picking, PNG and SVG all follow the accepted detour.
      expect(item.routePick, name).toBe('gateway-db')
      expect(item.pngRouteIsEdge, name).toBe(true)
      expect(item.svgRouteStrokes, name).toBeGreaterThan(0)
      expect(item.pngStraightIsEdge, name).toBe(false)
      expect(item.svgStraightStrokes, name).toBe(0)
    }
    for (const item of inspections) {
      // The accepted gateway label center is the drawn and pickable one.
      expect(item.labelPick, item.step).toBe('node:gateway:label')
      expect(item.svgHasGatewayLabel, item.step).toBe(true)
    }
    expect(errors).toEqual([])
  })

test('rejects real Worker results that arrive after the source moved on', async ({
  page
}) => {
  const errors = await open(page)
  const result = await page.evaluate(() =>
    window.layoutSequence.runLateWorker()
  )
  // A source change while the Worker computes makes the run stale.
  expect(result.computing).toMatchObject({
    status: 'stale',
    workersCreated: 1
  })
  expect(result.computing.error).toMatch(/superseded/)
  // A delivered Worker preview is not applied after a newer source change.
  expect(result.delivered).toMatchObject({
    readyStatus: 'preview',
    positions: 5,
    finalStatus: 'stale'
  })
  expect(result.delivered.workerMessages).toBeGreaterThanOrEqual(1)
  expect(result.delivered.applyError).toMatch(/superseded/)
  expect(result.pinsStable).toBe(true)
  expect(result.cameraStable).toBe(true)
  // The user's newest position wins over both Worker results.
  expect(result.ops).toEqual({ x: -320, y: 220 })
  expect(result.worker.created).toBe(result.worker.terminated)
  expect(errors).toEqual([])
})

test('records the declared Worker size profiles without timing gates', async ({
  page
}, testInfo) => {
  test.setTimeout(120_000)
  const errors = await open(page)
  const profiles = []
  for (const [name, size, runs] of [
    ['small', 6, 3],
    ['1k', 1000, 3],
    ['5k-stress', 5000, 1]
  ] as const)
    profiles.push(
      await page.evaluate(
        ([value, nodes, count]) =>
          window.layoutSequence.runProfile(value, nodes, count),
        [name, size, runs] as const
      )
    )
  const record = {
    profile: 'service-map@1 worker profiles',
    recordedAt: new Date().toISOString(),
    device: await page.evaluate(() => window.layoutSequence.device()),
    profiles
  }
  for (const profile of profiles)
    for (const sample of profile.samples)
      for (const value of Object.values(sample))
        expect(Number.isFinite(value)).toBe(true)
  await testInfo.attach('layout-sequence-profile.json', {
    body: JSON.stringify(record, null, 2),
    contentType: 'application/json'
  })
  if (process.env.GRAPHORA_LAYOUT_PROFILE_OUT)
    await writeFile(
      process.env.GRAPHORA_LAYOUT_PROFILE_OUT,
      `${JSON.stringify(record, null, 2)}\n`
    )
  expect(errors).toEqual([])
})

test('keeps the accepted node label visible away from reference zoom', async ({
  page
}) => {
  // Known deviation, recorded for the renderer label owner: LocalArtifactRepair
  // accepts label centers at reference zoom 1. At zoom 0.9 the Canvas renderer
  // re-validates that center in screen space, finds it blocked by the node box
  // and draws no label at all, without a fallback or a report. Remove `fail`
  // once the renderer falls back or reports the omission.
  test.fail()
  await open(page, 0.9)
  const { inspections } = (await page.evaluate(() =>
    window.layoutSequence.runScenario('new-only')
  )) as unknown as { inspections: Inspection[] }
  expect(inspections[0].labelPick).toBe('node:gateway:label')
})
