import { readFileSync } from 'node:fs'

import { expect, test, type Locator, type Page } from '@playwright/test'
import { stubOpenFreeMap } from '../../examples/geo-maplibre/tests/openfreemap-stub.js'

interface ExampleManifest {
  readonly examples: readonly ExampleManifestEntry[]
}

interface ExampleManifestEntry {
  readonly id: string
  readonly title: string
  readonly section: string
  readonly path: string
  readonly previewPath: string
}

interface CanvasSummary {
  readonly width: number
  readonly height: number
  readonly clientWidth: number
  readonly clientHeight: number
  readonly differentSamples: number
}

interface TestPoint {
  readonly x: number
  readonly y: number
}

const manifest = JSON.parse(
  readFileSync(
    new URL('../../examples/vanilla/manifest.json', import.meta.url),
    {
      encoding: 'utf8'
    }
  )
) as ExampleManifest

const examples = manifest.examples.map((example) => ({
  ...example,
  url: `/${example.path.replace(/^examples\//, '')}/`
}))

// The catalog displays task-oriented chapter titles while retaining the
// original manifest names as search terms.
const chapters = JSON.parse(
  readFileSync(
    new URL('../../examples/gallery/chapters.json', import.meta.url),
    'utf8'
  )
) as { examples: { id: string; title: string }[] }[]
const galleryTitles = new Map(
  chapters.flatMap(({ examples }) =>
    examples.map(({ id, title }) => [id, title] as const)
  )
)

const vanillaGallery = '/gallery/?section=vanilla#examples'
const canonicalPages = new Map([
  [
    'vanilla-what-if',
    {
      title: 'GraphSpotlight What-if Network Outages',
      heading: 'Reroute a depot trip'
    }
  ],
  [
    'vanilla-subtree-packing',
    {
      title: 'GraphSpotlight · Compact Subtree Packing',
      heading: 'Compare subtree packing'
    }
  ],
  [
    'vanilla-elk-layout',
    {
      title: 'GraphSpotlight pipeline layouts',
      heading: 'Explore a release pipeline'
    }
  ],
  [
    'vanilla-centrality-comparison',
    {
      title: 'GraphSpotlight · Compare Network Centrality',
      heading: 'Compare network centrality'
    }
  ]
])

function galleryPreviewLink(page: Page, example: ExampleManifestEntry) {
  const title = galleryTitles.get(example.id)
  if (!title) throw new Error(`Missing gallery title for ${example.id}`)
  return page
    .locator(`#examples-list [data-example-id="${example.id}"]:visible`)
    .getByRole('link', { name: `Open example: ${title}`, exact: true })
}

test.describe('vanilla browser examples', () => {
  for (const example of examples) {
    test(`${example.id} loads and renders a nonblank graph`, async ({
      page
    }) => {
      const runtimeErrors = watchRuntimeErrors(page)
      if (example.id === 'vanilla-geographic-infrastructure')
        await stubOpenFreeMap(page)

      const canonicalPage = canonicalPages.get(example.id)
      if (canonicalPage) {
        await page.goto(vanillaGallery)
        const link = galleryPreviewLink(page, example)
        await expect(link).toHaveAttribute('href', example.previewPath)
        const destination = new URL(example.previewPath, page.url())
        await link.focus()
        await expect(link).toBeFocused()
        await link.press('Enter')
        await expect(page).toHaveURL(destination.href)
        await expect(page).toHaveTitle(canonicalPage.title)
        await expect(
          page.getByRole('heading', {
            level: 1,
            name: canonicalPage.heading,
            exact: true
          })
        ).toBeVisible()
      } else {
        await page.goto(example.url)
        await expect(page).toHaveTitle(/GraphSpotlight/)
        await expect(page.getByRole('heading').first()).toBeVisible()
      }
      const canvases = page.locator(
        'canvas[data-graphora-renderer="canvas-2d"]'
      )
      await expect(canvases.first()).toBeVisible()
      for (const canvas of await canvases.all()) {
        await expectNonBlankGraphCanvas(page, canvas)
      }
      expect(runtimeErrors).toEqual([])
    })
  }

  test('manifest entries are covered by browser smoke tests', async ({
    page
  }) => {
    expect(examples.map((example) => example.id)).toEqual([
      'vanilla-waterpipe',
      'vanilla-network-topology',
      'vanilla-geographic-infrastructure',
      'vanilla-local-groups',
      'vanilla-group-scope',
      'vanilla-layout-updates',
      'vanilla-layout-lab',
      'vanilla-version-comparison',
      'vanilla-subtree-packing',
      'vanilla-structural-layouts',
      'vanilla-team-lanes',
      'vanilla-dependency-flow',
      'vanilla-investigations',
      'vanilla-what-if',
      'vanilla-edge-bundling',
      'vanilla-exploration',
      'vanilla-basic',
      'vanilla-data-roundtrip',
      'vanilla-force-layout',
      'vanilla-grid-layout',
      'vanilla-layout-geometry',
      'vanilla-interaction',
      'vanilla-custom-styles',
      'vanilla-visual-recipes',
      'vanilla-composable-filters',
      'vanilla-temporal-infrastructure',
      'vanilla-clustering',
      'vanilla-expand-collapse',
      'vanilla-image-export',
      'vanilla-node-shapes',
      'vanilla-batch-mutations',
      'vanilla-quick-start',
      'vanilla-first-graph',
      'vanilla-obstacle-routing',
      'vanilla-elk-layout',
      'vanilla-hop-rings',
      'vanilla-centrality-comparison',
      'vanilla-bounded-traversal',
      'vanilla-layers',
      'vanilla-csv-import',
      'vanilla-graphml',
      'vanilla-gexf',
      'vanilla-saved-queries',
      'vanilla-documentation-references',
      'vanilla-integration-inspector',
      'vanilla-investigation-story',
      'vanilla-spatial'
    ])

    await page.goto(vanillaGallery)
    await expect(
      page.getByRole('button', { name: 'Vanilla JavaScript', exact: true })
    ).toHaveAttribute('aria-pressed', 'true')
    await expect(
      page.locator('#examples-list [data-example-id]:visible')
    ).toHaveCount(examples.length)
    for (const example of examples) {
      const card = page.locator(
        `#examples-list [data-example-id="${example.id}"]:visible`
      )
      await expect(card).toHaveAttribute('data-original-title', example.title)
      await expect(card.getByRole('heading')).toHaveText(
        galleryTitles.get(example.id)!
      )
      await expect(galleryPreviewLink(page, example)).toHaveAttribute(
        'href',
        example.previewPath
      )
    }
  })

  test('data roundtrip applies edits and preserves the last valid graph on errors', async ({
    page
  }) => {
    const runtimeErrors = watchRuntimeErrors(page)
    await page.goto('/vanilla/data-roundtrip/')

    const canvas = await expectNonBlankGraphCanvas(page)
    const initialPixels = await canvas.evaluate((element) =>
      element.toDataURL()
    )
    const graph = page.locator('#graph')
    await expect(graph).toHaveAttribute('data-reload-count', '1')
    await expect(page.locator('#status')).toHaveText(
      'Reloaded 3 nodes and 2 edges from JSON.'
    )

    const savedJson = page.locator('#saved-json')
    await expect(savedJson).toHaveValue(/__edge:gateway->catalog:0/)
    const editedGraph = JSON.parse(await savedJson.inputValue()) as {
      nodes: Array<Record<string, unknown>>
      edges: Array<Record<string, unknown>>
    }
    editedGraph.nodes.push({
      id: 'inventory',
      label: 'Inventory',
      attributes: { team: 'commerce' }
    })
    editedGraph.edges.push({
      id: 'catalog-inventory',
      source: 'catalog',
      target: 'inventory',
      label: 'HTTPS'
    })
    await savedJson.fill(JSON.stringify(editedGraph, null, 2))
    const reload = page.getByRole('button', { name: 'Reload saved JSON' })
    await page.keyboard.press('Shift+Tab')
    await expect(
      page.getByRole('button', { name: 'Reconcile while keeping positions' })
    ).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(reload).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(graph).toHaveAttribute('data-reload-count', '2')
    await expect(page.locator('#status')).toHaveText(
      'Reloaded 4 nodes and 3 edges from JSON.'
    )
    await expectNonBlankGraphCanvas(page)
    const editedPixels = await canvas.evaluate((element) => element.toDataURL())
    expect(editedPixels).not.toBe(initialPixels)
    await expect(reload).toBeFocused()

    await savedJson.fill('{"nodes":')
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Shift+Tab')
    await expect(reload).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.locator('#status')).toContainText(
      'Graph JSON could not be parsed.'
    )
    await expect(graph).toHaveAttribute('data-reload-count', '2')
    await expectNonBlankGraphCanvas(page)
    expect(await canvas.evaluate((element) => element.toDataURL())).toBe(
      editedPixels
    )
    await expect(reload).toBeFocused()
    await expect(reload).toBeEnabled()
    expect(runtimeErrors).toEqual([])
  })

  test('basic example exposes render and layout lifecycle progress', async ({
    page
  }) => {
    const runtimeErrors = watchRuntimeErrors(page)

    await page.goto('/vanilla/basic/')

    await expect(page.getByLabel('Engine lifecycle')).toHaveText(
      /^render:scheduled → layout:started → layout:completed → render:before → render:after/
    )
    expect(runtimeErrors).toEqual([])
  })

  test('composable filters preserve source data and pick current provenance', async ({
    page
  }) => {
    const runtimeErrors = watchRuntimeErrors(page)
    await page.goto('/vanilla/composable-filters/')

    const canvas = await expectNonBlankGraphCanvas(page)
    const graph = page.locator('#graph')
    await expect(graph).toHaveAttribute('data-worker-layout', 'complete')
    await expect(graph).toHaveAttribute('data-source-count', '4')
    await expect(graph).toHaveAttribute('data-visible-count', '3')
    const sourceVersion = await graph.getAttribute('data-source-version')
    const initialPixels = await canvas.evaluate((element) =>
      element.toDataURL()
    )

    await page.getByRole('button', { name: 'Frontend only' }).click()

    await expect(graph).toHaveAttribute('data-source-count', '4')
    await expect(graph).toHaveAttribute('data-visible-count', '2')
    await expect(graph).toHaveAttribute('data-visible-node-ids', 'web,docs')
    await expect(graph).toHaveAttribute('data-source-version', sourceVersion!)
    await expect
      .poll(() => canvas.evaluate((element) => element.toDataURL()))
      .not.toBe(initialPixels)

    // Additional collapsed controls can put the lower Canvas area below the
    // browser viewport. Exercise the real node after bringing it into view.
    await canvas.scrollIntoViewIfNeeded()
    const point = await readExamplePoint(graph, 'web')
    const canvasBox = await canvas.boundingBox()
    expect(canvasBox).not.toBeNull()
    if (canvasBox === null) {
      throw new Error('Canvas bounding box disappeared before view picking.')
    }
    await page.mouse.click(canvasBox.x + point.x, canvasBox.y + point.y)

    await expect(page.locator('#status')).toHaveText(
      'Picked web from source web'
    )
    await expect(graph).toHaveAttribute('data-picked-node', 'web')
    await expect(graph).toHaveAttribute('data-picked-source-keys', 'web')
    expect(runtimeErrors).toEqual([])
  })

  test('image export example exports the current canvas viewport as a PNG data URL', async ({
    page
  }) => {
    const runtimeErrors = watchRuntimeErrors(page)

    await page.goto('/vanilla/image-export/')

    await expectNonBlankGraphCanvas(page)
    await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')

    await page.getByRole('button', { name: 'Export PNG' }).click()

    const status = page.locator('#export-status')
    await expect(status).toContainText('image/png')
    await expect(status).toContainText('#f7fbff')
    await expect
      .poll(() => status.evaluate((element) => element.dataset.imageUrl ?? ''))
      .toMatch(/^data:image\/png;base64,/)
    expect(runtimeErrors).toEqual([])
  })

  test('expand collapse restores members without moving surrounding nodes', async ({
    page
  }) => {
    await page.goto('/vanilla/expand-collapse/')
    const graph = page.locator('#graph')
    const positions = () =>
      graph.evaluate(
        (element) =>
          JSON.parse(element.dataset.positions ?? '{}') as Record<
            string,
            { x: number; y: number }
          >
      )
    const collapsed = await positions()

    await page.getByRole('button', { name: 'Backend', exact: true }).click()
    const expanded = await positions()
    expect(expanded.app).toEqual(collapsed.app)
    expect(expanded.panel).toEqual(collapsed.panel)
    expect(expanded.docs).toEqual(collapsed.docs)

    await page.getByRole('button', { name: 'Backend', exact: true }).click()
    await page.getByRole('button', { name: 'Backend', exact: true }).click()
    const restored = await positions()
    expect(restored.gateway).toEqual(expanded.gateway)
    expect(restored.jobs).toEqual(expanded.jobs)
    expect(restored.cache).toEqual(expanded.cache)
  })

  test('interaction example supports selecting and dragging a node', async ({
    page
  }) => {
    const runtimeErrors = watchRuntimeErrors(page)

    await page.goto('/vanilla/interaction/')

    const canvas = await expectNonBlankGraphCanvas(page)
    const graph = page.locator('#graph')
    await expect(graph).toHaveAttribute('data-ready', 'true')

    const startPoint = await readExamplePoint(graph, 'plan')
    const canvasBox = await canvas.boundingBox()

    expect(canvasBox).not.toBeNull()

    if (canvasBox === null) {
      throw new Error('Canvas bounding box disappeared before interaction.')
    }

    await page.mouse.click(
      canvasBox.x + startPoint.x,
      canvasBox.y + startPoint.y
    )
    await expect(page.locator('#status')).toHaveText('Selected plan')

    await page.mouse.move(
      canvasBox.x + startPoint.x,
      canvasBox.y + startPoint.y
    )
    await page.mouse.down()
    await page.mouse.move(
      canvasBox.x + startPoint.x + 44,
      canvasBox.y + startPoint.y + 28,
      {
        steps: 4
      }
    )
    await page.mouse.up()

    await expect(page.locator('#status')).toHaveText('1 nodes: completed')
    await expect
      .poll(async () => {
        const movedPoint = await readExamplePoint(graph, 'plan')
        return {
          x: Math.round(movedPoint.x - startPoint.x),
          y: Math.round(movedPoint.y - startPoint.y)
        }
      })
      .toEqual({ x: 44, y: 28 })
    expect(runtimeErrors).toEqual([])
  })

  test('interaction example renders an app-owned node context menu', async ({
    page
  }) => {
    const runtimeErrors = watchRuntimeErrors(page)

    await page.goto('/vanilla/interaction/')

    const canvas = await expectNonBlankGraphCanvas(page)
    const graph = page.locator('#graph')
    await expect(graph).toHaveAttribute('data-ready', 'true')

    const point = await readExamplePoint(graph, 'plan')
    const canvasBox = await canvas.boundingBox()

    expect(canvasBox).not.toBeNull()

    if (canvasBox === null) {
      throw new Error('Canvas bounding box disappeared before context menu.')
    }

    await page.mouse.click(canvasBox.x + point.x, canvasBox.y + point.y, {
      button: 'right'
    })
    await expect(page.getByRole('menu')).toBeVisible()
    await expect(page.locator('#status')).toHaveText('Menu for node plan')

    await page.getByRole('menuitem', { name: 'Inspect' }).click()

    await expect(page.locator('#status')).toHaveText('Inspect node plan')
    await expect(page.getByRole('menu')).toBeHidden()
    expect(runtimeErrors).toEqual([])
  })

  test('interaction example renders an app-owned node tooltip', async ({
    page
  }) => {
    const runtimeErrors = watchRuntimeErrors(page)

    await page.goto('/vanilla/interaction/')

    const canvas = await expectNonBlankGraphCanvas(page)
    const graph = page.locator('#graph')
    await expect(graph).toHaveAttribute('data-ready', 'true')

    const point = await readExamplePoint(graph, 'plan')
    const canvasBox = await canvas.boundingBox()

    expect(canvasBox).not.toBeNull()

    if (canvasBox === null) {
      throw new Error('Canvas bounding box disappeared before tooltip.')
    }

    await page.mouse.move(canvasBox.x + point.x, canvasBox.y + point.y)
    await expect(page.getByRole('tooltip')).toHaveText('Tooltip for node plan')

    await page.mouse.move(canvasBox.x + point.x + 220, canvasBox.y + point.y)
    await expect(page.getByRole('tooltip')).toBeHidden()
    expect(runtimeErrors).toEqual([])
  })
})

function watchRuntimeErrors(page: Page): string[] {
  const errors: string[] = []

  page.on('pageerror', (error) => {
    errors.push(error.message)
  })

  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text())
    }
  })

  return errors
}

async function expectNonBlankGraphCanvas(
  page: Page,
  canvas: Locator = page.locator(
    '#graph canvas[data-graphora-renderer="canvas-2d"]'
  )
): Promise<Locator> {
  await expect(canvas).toBeVisible()

  await expect
    .poll(
      async () => {
        const summary = await canvas.evaluate(readCanvasSummary)
        return (
          summary.width > 0 &&
          summary.height > 0 &&
          summary.clientWidth > 0 &&
          summary.clientHeight > 0 &&
          summary.differentSamples > 20
        )
      },
      {
        message: 'expected the GraphSpotlight canvas to contain drawing pixels'
      }
    )
    .toBe(true)

  return canvas
}

function readCanvasSummary(canvas: HTMLCanvasElement): CanvasSummary {
  const context = canvas.getContext('2d')

  if (context === null || canvas.width === 0 || canvas.height === 0) {
    return {
      width: canvas.width,
      height: canvas.height,
      clientWidth: canvas.clientWidth,
      clientHeight: canvas.clientHeight,
      differentSamples: 0
    }
  }

  const data = context.getImageData(0, 0, canvas.width, canvas.height).data
  const background = {
    red: data[0] ?? 0,
    green: data[1] ?? 0,
    blue: data[2] ?? 0,
    alpha: data[3] ?? 0
  }
  const step = Math.max(
    4,
    Math.floor(Math.min(canvas.width, canvas.height) / 80)
  )
  let differentSamples = 0

  for (let y = 0; y < canvas.height; y += step) {
    for (let x = 0; x < canvas.width; x += step) {
      const index = (y * canvas.width + x) * 4
      const red = data[index] ?? 0
      const green = data[index + 1] ?? 0
      const blue = data[index + 2] ?? 0
      const alpha = data[index + 3] ?? 0

      if (
        Math.abs(red - background.red) > 8 ||
        Math.abs(green - background.green) > 8 ||
        Math.abs(blue - background.blue) > 8 ||
        Math.abs(alpha - background.alpha) > 8
      ) {
        differentSamples += 1
      }
    }
  }

  return {
    width: canvas.width,
    height: canvas.height,
    clientWidth: canvas.clientWidth,
    clientHeight: canvas.clientHeight,
    differentSamples
  }
}

async function readExamplePoint(
  graph: Locator,
  nodeId: string
): Promise<TestPoint> {
  return graph.evaluate((element, requestedNodeId) => {
    const key = requestedNodeId
      .replace(/[^a-zA-Z0-9]+(.)/g, (_match, character: string) =>
        character.toUpperCase()
      )
      .replace(/^[A-Z]/, (character) => character.toLowerCase())
    const x = Number(element.dataset[`${key}X`])
    const y = Number(element.dataset[`${key}Y`])

    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      throw new Error(`Missing test point for node ${requestedNodeId}.`)
    }

    return { x, y }
  }, nodeId)
}

test('extension toggles do not accumulate subscriptions and engine destroy disposes it', async ({
  page
}) => {
  const runtimeErrors = watchRuntimeErrors(page)
  await page.goto('/vanilla/basic/')
  const counter = page.getByLabel('Extension render count')
  await expect
    .poll(async () => Number(await counter.textContent()))
    .toBeGreaterThan(0)
  for (let index = 0; index < 5; index++) {
    await page.click('#toggle-extension')
    const before = Number(await counter.textContent())
    await page.click('#render-graph')
    expect(Number(await counter.textContent())).toBe(before)
    await page.click('#toggle-extension')
    await page.click('#render-graph')
    expect(Number(await counter.textContent())).toBe(before + 1)
  }
  await page.click('#destroy-engine')
  await expect(counter).toHaveAttribute('data-disposed', 'true')
  await expect(page.locator('#graph canvas')).toHaveCount(0)
  await expect(page.locator('#toggle-extension')).toBeDisabled()
  expect(runtimeErrors).toEqual([])
})
