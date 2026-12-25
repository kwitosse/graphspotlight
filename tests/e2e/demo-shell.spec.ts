import { expect, test, type Page } from '@playwright/test'
import { stubOpenFreeMap } from '../../examples/geo-maplibre/tests/openfreemap-stub.js'
import { firstPaint } from './support/paint.js'

// Pages that use the shared demo shell (examples/shared/demo-shell.*).
const shellPages = [
  'vanilla/basic',
  'vanilla/interaction',
  'vanilla/exploration',
  'vanilla/layout-updates',
  'vanilla/grid-layout',
  'vanilla/force-layout',
  'vanilla/clustering',
  'vanilla/expand-collapse',
  'vanilla/batch-mutations',
  'vanilla/gexf',
  'vanilla/graphml',
  'react/basic',
  'react/callbacks',
  'react/layout-updates'
]

const darkPage = 'rgb(10, 16, 32)'
const lightPage = 'rgb(255, 255, 255)'

/** Average visible lightness of a 6×6 sample, including the canvas backdrop. */
async function canvasCornerLightness(page: Page): Promise<number> {
  return page
    .locator('canvas[data-graphora-renderer="canvas-2d"]')
    .first()
    .evaluate((canvas: HTMLCanvasElement) => {
      const backgroundLayers: string[] = []
      for (
        let element = canvas.parentElement;
        element;
        element = element.parentElement
      )
        backgroundLayers.unshift(getComputedStyle(element).backgroundColor)
      const sample = canvas.ownerDocument.createElement('canvas')
      sample.width = 6
      sample.height = 6
      const context = sample.getContext('2d')!
      for (const background of backgroundLayers) {
        context.fillStyle = background
        context.fillRect(0, 0, 6, 6)
      }
      context.drawImage(canvas, 4, 4, 6, 6, 0, 0, 6, 6)
      const data = context.getImageData(0, 0, 6, 6).data
      let sum = 0
      for (let index = 0; index < data.length; index += 4)
        sum += (data[index]! + data[index + 1]! + data[index + 2]!) / 3
      return sum / (data.length / 4)
    })
}

for (const path of shellPages) {
  test(`${path} uses the demo shell in light and dark`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.emulateMedia({ colorScheme: 'light' })
    await page.goto(`/${path}/`)
    await firstPaint(page)
    await expect(page.locator('body')).toHaveClass(/demo-shell/)
    await expect(page.locator('body')).toHaveCSS('background-color', lightPage)
    await expect(page.locator('.demo-header h1')).toBeVisible()
    await expect(
      page.locator('canvas[data-graphora-renderer="canvas-2d"]').first()
    ).toBeVisible()
    await expect.poll(() => canvasCornerLightness(page)).toBeGreaterThan(200)

    // The site appearance follows the system: no reload, graph repaints.
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect(page.locator('html')).toHaveAttribute(
      'data-graphora-theme',
      'dark'
    )
    await expect(page.locator('body')).toHaveCSS('background-color', darkPage)
    await expect(page.locator('.example-introduction')).toHaveCSS(
      'color',
      'rgb(241, 245, 251)'
    )
    await expect.poll(() => canvasCornerLightness(page)).toBeLessThan(60)

    await page.emulateMedia({ colorScheme: 'light' })
    await expect.poll(() => canvasCornerLightness(page)).toBeGreaterThan(200)
    expect(errors).toEqual([])
  })
}

test('dark mode keeps selection and camera; buttons show every state', async ({
  page
}) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/vanilla/interaction/')
  await firstPaint(page)
  const canvas = page.locator('canvas[data-graphora-renderer="canvas-2d"]')
  await expect(canvas).toBeVisible()
  await page.getByRole('button', { name: 'Select Plan + Build' }).click()
  const graph = page.locator('#graph')
  await expect(graph).toHaveAttribute('data-selection', /plan/)
  const before = await graph.getAttribute('data-selection')
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(page.locator('html')).toHaveAttribute(
    'data-graphora-theme',
    'light'
  )
  await expect(graph).toHaveAttribute('data-selection', before!)

  // Keyboard focus (not programmatic focus) shows the focus ring.
  const button = page.getByRole('button', { name: 'Focus left region' })
  await page.locator('.demo-header h1').click()
  for (let step = 0; step < 20; step++) {
    await page.keyboard.press('Tab')
    if (await button.evaluate((element) => element === document.activeElement))
      break
  }
  await expect(button).toBeFocused()
  await expect(button).toHaveCSS('outline-style', 'solid')
  await expect(button).toHaveCSS('outline-color', 'rgb(50, 79, 229)')
})

test('diagnostics stay reachable and collapse without losing focus', async ({
  page
}) => {
  await page.goto('/vanilla/basic/')
  await firstPaint(page)
  const diagnostics = page.locator('.demo-diagnostics')
  await expect(diagnostics).toHaveAttribute('open', '')
  await expect(page.getByRole('button', { name: 'Render graph' })).toBeVisible()
  const summary = diagnostics.locator('summary')
  await summary.focus()
  await page.keyboard.press('Enter')
  await expect(diagnostics).not.toHaveAttribute('open')
  await expect(summary).toBeFocused()
  await expect(page.getByRole('button', { name: 'Render graph' })).toBeHidden()
})

test('the graph stays usable next to the side panel on desktop and phone', async ({
  page
}) => {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 }
  ]) {
    await page.setViewportSize(viewport)
    await page.goto('/vanilla/exploration/')
    await firstPaint(page)
    const stage = await page.locator('.demo-stage').boundingBox()
    const panel = await page.locator('.demo-panel').boundingBox()
    expect(stage!.width).toBeGreaterThan(Math.min(viewport.width - 40, 600))
    // Side by side on desktop, stacked on phones; never overlapping.
    const overlaps =
      stage!.x < panel!.x + panel!.width &&
      panel!.x < stage!.x + stage!.width &&
      stage!.y < panel!.y + panel!.height &&
      panel!.y < stage!.y + stage!.height
    expect(overlaps).toBe(false)
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBeLessThanOrEqual(viewport.width)
  }
})

const remainingShellPages = [
  'vanilla/local-groups',
  'react/local-groups',
  'react/html-nodes',
  'vanilla/dependency-flow',
  'react/dependency-flow',
  'vanilla/layers',
  'vanilla/image-export',
  'vanilla/custom-styles',
  'vanilla/node-shapes',
  'vanilla/data-roundtrip',
  'vanilla/composable-filters',
  'vanilla/obstacle-routing',
  'vanilla/layout-geometry',
  'vanilla/structural-layouts',
  'vanilla/edge-bundling',
  'vanilla/investigations',
  'vanilla/version-comparison',
  'vanilla/layout-lab',
  'vanilla/bounded-traversal',
  'vanilla/saved-queries',
  'react/saved-queries',
  'vanilla/documentation-references',
  'vanilla/integration-inspector',
  'vanilla/csv-import',
  'geo-maplibre/vanilla',
  'geo-maplibre/react'
]

for (const path of remainingShellPages) {
  test(`${path} follows the shared appearance at desktop and phone widths`, async ({
    page
  }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    const isGeo = path.startsWith('geo-maplibre/')
    if (isGeo) await stubOpenFreeMap(page)
    const fixedPalette = path === 'vanilla/custom-styles'
    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 }
    ]) {
      await page.setViewportSize(viewport)
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
      await page.goto(`/${path}/`)
      await firstPaint(page)
      await expect(page.locator('body')).toHaveClass(/demo-shell/)
      await expect(page.locator('body')).toHaveCSS(
        'background-color',
        lightPage
      )
      await expect(
        page.getByRole('heading', { level: 1 }).first()
      ).toBeVisible()
      const canvas = page
        .locator('canvas[data-graphora-renderer="canvas-2d"]')
        .first()
      await expect(canvas).toBeVisible()
      await canvas.evaluate((element) => {
        element.dataset.appearanceFixture = 'retained'
      })
      if (!isGeo)
        await expect
          .poll(() => canvasCornerLightness(page))
          .toBeGreaterThan(200)
      await page.emulateMedia({ colorScheme: 'dark' })
      await expect(page.locator('body')).toHaveCSS('background-color', darkPage)
      await expect(canvas).toHaveAttribute(
        'data-appearance-fixture',
        'retained'
      )
      if (!isGeo && !fixedPalette)
        await expect.poll(() => canvasCornerLightness(page)).toBeLessThan(75)
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth)
      ).toBeLessThanOrEqual(viewport.width)
      await page.emulateMedia({ colorScheme: 'light' })
      await expect(page.locator('body')).toHaveCSS(
        'background-color',
        lightPage
      )
      if (!isGeo)
        await expect
          .poll(() => canvasCornerLightness(page))
          .toBeGreaterThan(200)
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth)
      ).toBeLessThanOrEqual(viewport.width)
    }
    expect(errors).toEqual([])
  })
}

test('a themed HTML card keeps its draft and keyboard focus', async ({
  page
}) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/react/html-nodes/')
  await firstPaint(page)
  const note = page.getByRole('textbox', { name: 'api note' })
  await note.fill('Keep this draft')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Shift+Tab')
  await expect(note).toBeFocused()
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(note).toBeFocused()
  await expect(note).toHaveValue('Keep this draft')
  await expect(note).toHaveCSS('outline-color', 'rgb(155, 178, 255)')
})
