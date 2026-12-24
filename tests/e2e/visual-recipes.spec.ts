import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

// These checks read Canvas pixels at CSS positions.
test.use({ deviceScaleFactor: 1 })

test('uses the desktop cursor for picking and panning the screen grid', async ({
  page
}) => {
  await page.setViewportSize({ width: 640, height: 820 })
  await page.goto('/vanilla/visual-recipes/index.html')
  const graph = page.locator('#graph')
  const canvas = graph.locator('canvas')
  await expect(canvas).toHaveCSS('cursor', 'grab')
  const grid = await graph.evaluate((host) => getComputedStyle(host).background)
  expect(grid).toContain('radial-gradient')
  const box = (await graph.boundingBox())!
  // The small fixture is 420 world units wide. Fit leaves 47 px at each edge.
  const zoom = (box.width - 94) / 420
  const left = box.x + 47
  const top = box.y + box.height / 2 - 60.2 * zoom
  await page.mouse.move(left, top)
  await expect(canvas).toHaveCSS('cursor', 'pointer')
  await page.mouse.click(left, top)
  await expect(page.locator('#selection')).toContainText('Service 1')

  const blank = { x: box.x + 16, y: box.y + 16 }
  await page.mouse.move(blank.x, blank.y)
  await expect(canvas).toHaveCSS('cursor', 'grab')
  await page.mouse.down()
  await page.mouse.move(blank.x + 28, blank.y + 24, { steps: 4 })
  await expect(canvas).toHaveCSS('cursor', 'grabbing')
  await page.mouse.up()
  await expect(canvas).toHaveCSS('cursor', 'grab')
  expect(
    await graph.evaluate((host) => getComputedStyle(host).background)
  ).toBe(grid)
  await page.mouse.move(left + 28, top + 24)
  await expect(canvas).toHaveCSS('cursor', 'pointer')
  await page.mouse.move(box.x, box.y - 8)
  await expect(canvas).toHaveCSS('cursor', 'grab')
})

test('keeps the screen grid out of print and the downloaded graph PNG', async ({
  page
}) => {
  await page.goto('/vanilla/visual-recipes/index.html')
  const graph = page.locator('#graph')
  const canvas = graph.locator('canvas')
  await expect(graph).toHaveCSS('background-size', '24px 24px')
  await page.getByText('Share this setup', { exact: true }).click()
  const png = page.getByRole('button', { name: 'Download graph PNG' })
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    png.click()
  ])
  expect(download.suggestedFilename()).toBe('service-graph.png')
  const bytes = await readFile(await download.path())
  const bitmap = await page.evaluate(async (base64) => {
    const image = new Image()
    image.src = `data:image/png;base64,${base64}`
    await image.decode()
    const decoded = document.createElement('canvas')
    decoded.width = image.width
    decoded.height = image.height
    const context = decoded.getContext('2d')!
    context.drawImage(image, 0, 0)
    const pixels = context.getImageData(0, 0, image.width, image.height).data
    const corner = context.getImageData(0, 0, 24, 24).data
    return {
      hasGraph: pixels.some((value, index) => index % 4 === 3 && value === 255),
      cornerIsClear: corner.every((value) => value === 0)
    }
  }, bytes.toString('base64'))
  expect(bitmap).toEqual({ hasGraph: true, cornerIsClear: true })

  await page.emulateMedia({ media: 'print' })
  await expect(graph).toHaveCSS('background-image', 'none')
  await expect(graph).toHaveCSS('print-color-adjust', 'exact')
  await expect(canvas).toBeVisible()
  await expect(png).toBeHidden()
  await expect(
    page.getByRole('heading', { name: 'Switch visual styles' })
  ).toBeVisible()
})

test('changes and resets rendered recipes, with full labels available on narrow screens', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 830 })
  await page.goto('/vanilla/visual-recipes/index.html')
  const recipe = page.getByLabel('Recipe')
  const scene = page.getByLabel('Scene')
  const canvas = page.locator('#graph canvas').first()
  const edgePixel = () =>
    canvas.evaluate((node: HTMLCanvasElement) => {
      // Midpoint between the first two small-scene service nodes.
      const x = Math.round(node.width / 2 - (node.width - 94) / 3)
      const y = Math.round(node.height / 2 - ((node.width - 94) / 3) * 0.43)
      return [...node.getContext('2d')!.getImageData(x, y - 3, 1, 7).data]
    })

  // The edge is part of the first complete frame.
  await expect.poll(async () => (await edgePixel()).some(Boolean)).toBe(true)
  const initial = await edgePixel()
  const override = page.getByLabel('Stronger edge lines')
  await override.check()
  await expect.poll(edgePixel).not.toEqual(initial)
  await page.getByRole('button', { name: 'Reset appearance' }).click()
  await expect(override).not.toBeChecked()
  await expect.poll(edgePixel).toEqual(initial)

  await recipe.selectOption('dependencies')
  await expect(page.locator('#encoding')).toContainText(
    'Arrowheads point to dependencies'
  )
  await recipe.selectOption('cards')
  await scene.selectOption('long')
  await page.getByText('Service data', { exact: true }).click()
  await page.getByLabel('Read a service').selectOption('service-3')
  await expect(page.locator('#service-data')).toContainText(
    'Order fulfillment and reconciliation'
  )
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(390)
})

test('reopens the selected visual recipe options from a copyable URL', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(
    '/vanilla/visual-recipes/?recipe=invalid&scene=invalid&theme=invalid'
  )
  await expect(
    page.getByRole('combobox', { name: 'Recipe', exact: true })
  ).toHaveValue('network')
  await expect(
    page.getByRole('combobox', { name: 'Scene', exact: true })
  ).toHaveValue('small')
  await page
    .getByRole('combobox', { name: 'Recipe', exact: true })
    .selectOption('dependencies')
  await page
    .getByRole('combobox', { name: 'Scene', exact: true })
    .selectOption('dense')
  await page
    .getByRole('combobox', { name: 'Theme', exact: true })
    .selectOption('dark')
  await page.getByLabel('Category filter').selectOption('fallback')
  await page.getByLabel('Stronger edge lines').check()
  await page.getByLabel('Reverse source order').check()
  await page.getByText('Share this setup', { exact: true }).click()
  const url = await page.getByRole('textbox', { name: 'Link' }).inputValue()
  expect(Object.fromEntries(new URL(url).searchParams)).toEqual({
    recipe: 'dependencies',
    scene: 'dense',
    theme: 'dark',
    'category-filter': 'fallback',
    override: '1',
    reverse: '1'
  })
  await page.goto(url)
  await expect(
    page.getByRole('combobox', { name: 'Recipe', exact: true })
  ).toHaveValue('dependencies')
  await expect(
    page.getByRole('combobox', { name: 'Scene', exact: true })
  ).toHaveValue('dense')
  await expect(page.locator('html')).toHaveAttribute(
    'data-graphora-theme',
    'dark'
  )
  await expect(page.getByLabel('Category filter')).toHaveValue('fallback')
  await expect(page.getByLabel('Stronger edge lines')).toBeChecked()
  await expect(page.getByLabel('Reverse source order')).toBeChecked()
  await expect(page.locator('#encoding')).toContainText(
    'Arrowheads point to dependencies'
  )
  await page.getByRole('button', { name: 'Reset appearance' }).click()
  await page.getByText('Share this setup', { exact: true }).click()
  const reset = new URL(
    await page.getByRole('textbox', { name: 'Link' }).inputValue()
  )
  expect(reset.searchParams.get('recipe')).toBe('network')
  expect(reset.searchParams.has('override')).toBe(false)
  expect(reset.searchParams.has('category-filter')).toBe(false)
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(390)
})

test('uses the camera by keyboard and touch on a narrow reduced-motion screen', async ({
  browser,
  baseURL
}) => {
  const page = await browser.newPage({
    baseURL,
    viewport: { width: 320, height: 740 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce'
  })
  try {
    await page.goto('/vanilla/visual-recipes/?recipe=dependencies&scene=dense')
    await expect(page.locator('#encoding')).toContainText('Arrowheads')
    const canvas = page.locator('#graph canvas')
    await expect(canvas).toHaveCSS('cursor', 'auto')
    const bitmap = () =>
      canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
    const zoomIn = page.getByRole('button', { name: 'Zoom in' })
    const zoomOut = page.getByRole('button', { name: 'Zoom out' })
    const fit = page.getByRole('button', { name: 'Fit graph' })
    await fit.tap()
    const overview = await bitmap()
    for (const control of [zoomIn, zoomOut, fit]) {
      await expect(control).toBeInViewport({ ratio: 1 })
      const box = await control.boundingBox()
      expect(box!.width).toBeGreaterThanOrEqual(44)
      expect(box!.height).toBeGreaterThanOrEqual(44)
    }
    await zoomIn.focus()
    await page.keyboard.press('Enter')
    await expect.poll(bitmap).not.toBe(overview)
    await zoomOut.focus()
    await page.keyboard.press('Space')
    await expect.poll(bitmap).toBe(overview)
    await zoomIn.tap()
    await expect.poll(bitmap).not.toBe(overview)
    await fit.tap()
    await expect.poll(bitmap).toBe(overview)
    const data = page.getByText('Service data', { exact: true })
    await data.focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Tab')
    const service = page.getByLabel('Read a service')
    await expect(service).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Tab')
    const select = page.getByRole('button', {
      name: 'Select service',
      exact: true
    })
    await expect(select).toBeFocused()
    await page.keyboard.press('Space')
    await expect(page.locator('#selection')).toContainText('Service 2')
    await service.selectOption('service-1')
    await select.tap()
    await expect(page.locator('#selection')).toContainText('Service 1')
    await expect(canvas).toHaveCSS('cursor', 'auto')
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBe(320)
  } finally {
    await page.close()
  }
})

test('paints readable dense labels and recolors dimmed text with the live theme', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  await page.addInitScript(() => {
    const fillText = CanvasRenderingContext2D.prototype.fillText
    const drawn = new Map<string, Set<string>>()
    Object.assign(window, { drawnRecipeLabels: drawn })
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y) {
      if (
        this.canvas.closest('#graph') &&
        x >= 40 &&
        x <= this.canvas.clientWidth - 65 &&
        y >= 20 &&
        y <= this.canvas.clientHeight - 20
      ) {
        const color = String(this.fillStyle)
        const labels = drawn.get(color) ?? new Set<string>()
        labels.add(text)
        drawn.set(color, labels)
      }
      return fillText.call(this, text, x, y)
    }
  })
  const paintedLabels = (color: string) =>
    page.evaluate((key) => {
      const { drawnRecipeLabels } = window as unknown as {
        drawnRecipeLabels: Map<string, Set<string>>
      }
      return [...(drawnRecipeLabels.get(key) ?? [])].filter((text) =>
        /^Service \d+$/.test(text)
      ).length
    }, color)
  await page.goto('/vanilla/visual-recipes/?recipe=dependencies&scene=dense')
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await expect.poll(() => paintedLabels('#24241e')).toBeGreaterThanOrEqual(3)

  await page.getByText('Service data', { exact: true }).click()
  await page.getByRole('button', { name: 'Highlight connections' }).click()
  await expect(page.locator('#connections')).toContainText('Service 1')
  await expect.poll(() => paintedLabels('#57594f')).toBeGreaterThanOrEqual(3)
  await page.getByLabel('Theme').selectOption('dark')
  await expect.poll(() => paintedLabels('#a7ab9f')).toBeGreaterThanOrEqual(3)
  await expect(page.locator('#connections')).toContainText('Service 1')
})
