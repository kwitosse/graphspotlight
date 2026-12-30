import { readFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { expect, test, type Locator } from '@playwright/test'
import { stubOpenFreeMap } from '../../examples/geo-maplibre/tests/openfreemap-stub.js'

const manifest = JSON.parse(
  readFileSync(new URL('../../examples/manifest.json', import.meta.url), 'utf8')
) as {
  examples: {
    id: string
    previewPath: string
    prompt: string
    sourcePath: string
    guidePath?: string
  }[]
}

for (const example of manifest.examples) {
  test(`${example.id} introduces the graph and fits a narrow touch viewport`, async ({
    browser,
    baseURL
  }, testInfo) => {
    const context = await browser.newContext({
      baseURL,
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      reducedMotion: 'reduce'
    })
    const contextGeometry: unknown[] = []
    try {
      const page = await context.newPage()
      if (example.id.endsWith('-geographic-infrastructure'))
        await stubOpenFreeMap(page)
      await page.goto(
        new URL(example.previewPath, new URL('/gallery/', baseURL)).pathname
      )
      const intro = page.locator('.example-introduction')
      await expect(intro).toContainText(example.prompt)
      let sourceHref = `/source/${example.sourcePath}.html`
      if (/^(vanilla|react)-(quick-start|first-graph)$/.test(example.id)) {
        const response = await page.request.get('/revision.txt')
        expect(response.ok()).toBe(true)
        const revision = (await response.text()).trim()
        expect(revision).toMatch(/^(local|[a-f0-9]{40})$/)
        sourceHref = `/source/revisions/${revision}/${example.sourcePath}.html`
      }
      await expect(
        intro.getByRole('link', { name: 'View source', includeHidden: true })
      ).toHaveAttribute('href', sourceHref)
      await expect(
        intro.getByRole('link', {
          name: 'Read the guide',
          includeHidden: true
        })
      ).toHaveAttribute('href', example.guidePath ?? '/docs/examples/')
      const canvas = page
        .locator('canvas[data-graphora-renderer="canvas-2d"]')
        .first()
      await expect(canvas).toBeVisible()

      for (const width of [390, 320, 768, 1440, 390]) {
        const state = (at: string) =>
          Promise.race([
            page.evaluate(async (at) => {
              const all = [...document.querySelectorAll('canvas')]
              let frames = 0
              const end = performance.now() + 500
              while (performance.now() < end) {
                await new Promise((done) => requestAnimationFrame(done))
                frames++
              }
              return JSON.stringify({
                at,
                frames,
                inner: [innerWidth, innerHeight, outerWidth, outerHeight],
                visual: [
                  visualViewport?.width,
                  visualViewport?.height,
                  visualViewport?.scale
                ],
                root: [
                  document.documentElement.clientWidth,
                  document.documentElement.clientHeight,
                  document.documentElement.scrollWidth
                ],
                canvas: all.map((c) => [
                  c.style.width,
                  c.style.height,
                  c.getBoundingClientRect().width,
                  c.parentElement!.clientWidth
                ])
              })
            }, at),
            new Promise<string>((done) =>
              setTimeout(() => done(`${at}: page does not answer`), 4000)
            )
          ])
        const log = [await state('before')]
        const resized = page
          .setViewportSize({ width, height: 844 })
          .then(() => true)
        const waited = await Promise.race([
          resized,
          new Promise<false>((done) => setTimeout(() => done(false), 4000))
        ])
        if (!waited) {
          log.push(await state('stuck'))
          await page.evaluate(() => {
            for (const c of document.querySelectorAll('canvas'))
              c.style.maxWidth = ''
          })
          log.push(await state('without maxWidth'))
          const later = await Promise.race([
            resized,
            new Promise((done) => setTimeout(() => done(false), 2000))
          ])
          throw new Error(
            `DUMP to ${width}, then resolved: ${later}\n${log.join('\n')}`
          )
        }
        if (width <= 390) {
          // Closed, the menu is one row. Open, it lies over the demo, so the
          // graph keeps its place and size.
          const menu = intro.getByRole('button', { name: 'Menu' })
          const navigation = intro.getByRole('navigation')
          await expect(navigation).toBeHidden()
          expect(
            (await intro.locator('.example-bar').boundingBox())!.height
          ).toBeLessThanOrEqual(60)
          await menu.click()
          const links = navigation.getByRole('link')
          await expect(links).toHaveCount(6)
          for (const link of await links.all()) {
            const box = (await link.boundingBox())!
            expect(box.height).toBeGreaterThanOrEqual(44)
            expect(box.x).toBeGreaterThanOrEqual(0)
            expect(box.x + box.width).toBeLessThanOrEqual(width)
          }
          // Compare both states in one frame, since some demos keep loading.
          const [open, closed] = await canvas.evaluate((element) => {
            const bar = document.querySelector<HTMLElement>('.example-bar')!
            const measure = () => element.getBoundingClientRect().toJSON()
            const open = measure()
            bar.dataset.menu = 'closed'
            const closed = measure()
            bar.dataset.menu = 'open'
            return [open, closed]
          })
          expect(open).toEqual(closed)
          await page.keyboard.press('Escape')
          await expect(navigation).toBeHidden()
          await expect(menu).toBeFocused()
        }
        await expect
          .poll(
            async () => {
              const graph = await canvas.boundingBox()
              const documentWidth = await page.evaluate(
                () => document.documentElement.scrollWidth
              )
              const fits =
                graph &&
                graph.x >= -1 &&
                graph.x + graph.width <= width + 1 &&
                graph.width >= Math.min(width - 75, 280) &&
                graph.y < 650 &&
                documentWidth <= width + 1
              return fits ? 'fits' : { graph, documentWidth }
            },
            { message: `Graph starts in view at ${width} × 844` }
          )
          .toBe('fits')
        const context = await intro.evaluate((element) => {
          const details =
            element.querySelector<HTMLDetailsElement>('.example-context')!
          const summary = details.querySelector('summary')!
          const canvas = document.querySelector(
            'canvas[data-graphora-renderer="canvas-2d"]'
          )!
          const box = (node: Element) => {
            const style = getComputedStyle(node)
            return {
              bounds: node.getBoundingClientRect().toJSON(),
              margin: style.margin,
              padding: style.padding,
              borderWidth: style.borderWidth,
              fontSize: style.fontSize,
              lineHeight: style.lineHeight,
              background: style.backgroundColor
            }
          }
          const graph = canvas.getBoundingClientRect().toJSON()
          const disclosure = box(details)
          const summaryBox = box(summary)
          details.hidden = true
          const absentGraphY = canvas.getBoundingClientRect().y
          details.hidden = false
          return {
            width: innerWidth,
            graph,
            absentGraphY,
            closedHeightDelta: graph.y - absentGraphY,
            disclosure,
            summary: summaryBox,
            navigationRows: [
              ...new Set(
                [...details.parentElement!.children].map((node) =>
                  Math.round(node.getBoundingClientRect().top)
                )
              )
            ].length
          }
        })
        contextGeometry.push(context)
        expect(
          context.closedHeightDelta,
          `Closed context adds no startup height at ${width}px`
        ).toBe(0)
        expect(context.navigationRows).toBeLessThanOrEqual(2)
      }
    } finally {
      const geometryFile = testInfo.outputPath('closed-context-geometry.json')
      await writeFile(
        geometryFile,
        JSON.stringify(
          { id: example.id, measurements: contextGeometry },
          null,
          2
        )
      )
      await testInfo.attach('closed-context-geometry', {
        path: geometryFile,
        contentType: 'application/json'
      })
      await context.close()
    }
  })
}

test('tap the Backend group and keep all services inside the resized scene', async ({
  browser,
  baseURL
}) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true
  })
  try {
    const page = await context.newPage()
    await page.goto('/vanilla/expand-collapse/')
    const surface = page.locator('#graph')
    const canvas = surface.locator('canvas')
    await expect(canvas).toBeVisible()
    await expect(surface).toHaveAttribute('data-screen', /group:backend/)
    const initial = await screenPositions(surface)
    const backend = initial['group:backend']!
    await canvas.tap({ position: backend })
    await expect(page.locator('#status')).toContainText(
      'Backend shows Gateway, Jobs and Cache'
    )
    await expect(page.getByRole('button', { name: 'Backend' })).toHaveAttribute(
      'aria-expanded',
      'true'
    )

    const expanded = await screenPositions(surface)
    expect(expanded).toHaveProperty('gateway')
    expect(expanded).toHaveProperty('jobs')
    expect(expanded).toHaveProperty('cache')
    expect(expanded['docs']).toEqual(initial['docs'])

    await page.setViewportSize({ width: 320, height: 800 })
    await expect
      .poll(async () => {
        const positions = await screenPositions(surface)
        const box = (await canvas.boundingBox())!
        return Object.values(positions).every(
          ({ x, y }) =>
            x >= 24 && x <= box.width - 24 && y >= 24 && y <= box.height - 24
        )
      })
      .toBe(true)
    await page.getByRole('button', { name: 'Backend' }).press('Enter')
    await expect(page.locator('#status')).toContainText('Backend is collapsed')
  } finally {
    await context.close()
  }
})

function screenPositions(
  surface: Locator
): Promise<Record<string, { x: number; y: number }>> {
  return surface.evaluate((node) => JSON.parse(node.dataset.screen ?? '{}'))
}

test('shows the exported PNG and offers that exact file for download', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/vanilla/image-export/')
  await page.getByRole('button', { name: 'Export PNG', exact: true }).click()
  const image = page.getByRole('img', {
    name: 'Exported service dependency graph'
  })
  await expect(image).toBeVisible()
  await expect
    .poll(() =>
      image.evaluate((element: HTMLImageElement) => element.naturalWidth)
    )
    .toBeGreaterThan(0)
  await expect(
    page.getByRole('link', { name: 'Download image' })
  ).toHaveAttribute('href', (await image.getAttribute('src'))!)
})

test('frames the export fixture node bodies after resizing the canvas', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/vanilla/image-export/')
  await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')
  const canvas = page.locator('#graph canvas')
  for (const width of [1440, 320, 1440]) {
    await page.setViewportSize({ width, height: 1000 })
    await expect
      .poll(() =>
        canvas.evaluate((element: HTMLCanvasElement) => {
          const { width, height } = element
          const pixels = element
            .getContext('2d')!
            .getImageData(0, 0, width, height).data
          // Stage fills: intake, processing, output (see the legend).
          const fills = new Set([0x0f766e, 0x4f46e5, 0xc2410c])
          const columns = new Uint8Array(width)
          for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
              const i = (y * width + x) * 4
              const color =
                (pixels[i]! << 16) + (pixels[i + 1]! << 8) + pixels[i + 2]!
              if (!fills.has(color)) continue
              if (x < 8 || y < 8 || x >= width - 8 || y >= height - 8) return 0
              columns[x] = 1
            }
          }
          // Count separate node bodies along the row of five stages.
          let bodies = 0
          for (let x = 0; x < width; x++)
            if (columns[x] && !columns[x - 1]) bodies++
          return bodies
        })
      )
      .toBe(5)
  }
})

test('switches between clusters and the original service network', async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto('/vanilla/clustering/')
  const canvas = page.locator('#graph canvas')
  await expect(page.locator('#status')).toContainText('3 clusters and Partner')
  const clusters = await canvas.evaluate((element: HTMLCanvasElement) =>
    element.toDataURL()
  )
  const compare = page.getByRole('button', { name: 'Show all services' })
  const collapse = page.getByRole('button', { name: 'Show clusters' })
  await compare.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#status')).toContainText('7 original services')
  await expect(collapse).toBeFocused()
  await expect
    .poll(() =>
      canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
    )
    .not.toBe(clusters)
  await page.keyboard.press('Enter')
  await expect(page.locator('#status')).toContainText('3 clusters and Partner')
  await expect(compare).toBeFocused()
})

test('keeps all seven topology nodes painted inside the geographic example on resize', async ({
  page
}) => {
  // Hold geographic startup so the visitor can switch before the map paints.
  await page.route('https://tiles.openfreemap.org/styles/positron', (route) =>
    route.abort()
  )
  // Keep the worker pending instead of failing it, so this exercises the
  // visitor's own topology switch while initialization is still in progress.
  let releaseWorker!: () => void
  const pendingWorker = new Promise<void>((resolve) => {
    releaseWorker = resolve
  })
  await page.route('**/maplibre-gl-worker-*.js', async (route) => {
    await pendingWorker
    await route.continue()
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/geo-maplibre/vanilla/', { waitUntil: 'domcontentloaded' })
  await page
    .getByRole('button', { name: 'Show topology' })
    .click()
    .finally(releaseWorker)
  await expect(
    page.getByRole('heading', { name: 'Same source topology' })
  ).toBeVisible()
  const canvas = page.locator(
    '#overlay canvas[data-graphora-renderer="canvas-2d"]'
  )
  for (const width of [390, 320, 1440, 390]) {
    await page.setViewportSize({ width, height: 844 })
    await expect
      .poll(() =>
        canvas.evaluate((element: HTMLCanvasElement) => {
          const { width, height } = element
          const pixels = element
            .getContext('2d')!
            .getImageData(0, 0, width, height).data
          const isNode = (index: number) =>
            pixels[index * 4] === 18 &&
            pixels[index * 4 + 1] === 107 &&
            pixels[index * 4 + 2] === 134 &&
            pixels[index * 4 + 3] === 255
          const visited = new Uint8Array(width * height)
          let bodies = 0
          for (let index = 0; index < visited.length; index++) {
            if (visited[index] || !isNode(index)) continue
            const next = [index]
            visited[index] = 1
            let size = 0
            while (next.length) {
              const point = next.pop()!
              const x = point % width
              const y = Math.floor(point / width)
              if (x < 5 || x >= width - 5 || y < 5 || y >= height - 5) return -1
              size++
              for (const neighbor of [
                point - 1,
                point + 1,
                point - width,
                point + width
              ]) {
                if (
                  neighbor < 0 ||
                  neighbor >= visited.length ||
                  visited[neighbor] ||
                  !isNode(neighbor)
                )
                  continue
                visited[neighbor] = 1
                next.push(neighbor)
              }
            }
            if (size > 4) bodies++
          }
          return bodies
        })
      )
      .toBe(7)
  }
})
