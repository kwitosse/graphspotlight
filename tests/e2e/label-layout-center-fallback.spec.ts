import { expect, test } from '@playwright/test'
import { createServer as createNetServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { createServer, type ViteDevServer } from 'vite'

// A node label whose artifact layoutCenter was accepted at zoom 1 (as layout
// repair does) must not disappear when the camera zooms to 0.9 and that center
// is blocked by its own node. Found by the LAY-15 service-map sequence (#373).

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
    root: fileURLToPath(new URL('./fixtures/label-fallback', import.meta.url)),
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

for (const [zoom, fallback] of [
  [1, null],
  [0.9, 'owner']
] as const)
  test(`keeps an accepted node label visible at zoom ${zoom}`, async ({
    page
  }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(origin)
    await expect(page.getByRole('status')).toHaveText('Ready')
    // A scheduling pause can exhaust the placement budget before this geometry check.
    await page.evaluate(() => {
      performance.now = () => 0
    })
    const result = await page.evaluate(
      (value) => window.labelFallback.run(value),
      zoom
    )
    expect(result).toMatchObject({
      status: 'placed',
      fallback,
      labelPick: 'node:gateway:label',
      svgHasLabel: true
    })
    if (fallback === null)
      expect(result.worldCenter).toEqual(result.layoutCenter)
    else expect(result.worldCenter!.y).toBeGreaterThan(result.layoutCenter.y)
    expect(errors).toEqual([])
  })

test('SVG export draws a plain label at the height that Canvas uses', async ({
  page
}) => {
  await page.goto(origin)
  await expect(page.locator('#status')).toHaveText('Ready')
  // Below its node, and centered on a point like an edge label.
  for (const center of [undefined, { x: 0, y: -40 }]) {
    const { canvas, svg } = await page.evaluate(
      (point) => window.labelFallback.labelRows(point),
      center
    )
    expect(canvas[1]! - canvas[0]!).toBeGreaterThan(8)
    // Browsers round glyph edges differently in the two drawings.
    for (const end of [0, 1])
      expect(Math.abs(svg[end]! - canvas[end]!)).toBeLessThanOrEqual(1)
  }
})
