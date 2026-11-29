import { expect, test } from '@playwright/test'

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
  await page.getByText('Reproduce this recipe', { exact: true }).click()
  const url = await page
    .getByRole('textbox', { name: 'Reproduction URL' })
    .inputValue()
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
  await page.getByText('Reproduce this recipe', { exact: true }).click()
  const reset = new URL(
    await page.getByRole('textbox', { name: 'Reproduction URL' }).inputValue()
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
    reducedMotion: 'reduce'
  })
  try {
    await page.goto('/vanilla/visual-recipes/?recipe=dependencies&scene=dense')
    await expect(page.locator('#encoding')).toContainText('Arrowheads')
    const canvas = page.locator('#graph canvas')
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
