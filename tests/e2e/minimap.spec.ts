import { expect, test } from '@playwright/test'

test('overview follows visible groups and supports keyboard navigation without source edits', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/composable-filters/')
  const graph = page.locator('#graph')
  await expect(graph).toHaveAttribute('data-worker-layout', 'complete')
  const version = await graph.getAttribute('data-source-version')
  await page.getByRole('button', { name: 'Show overview', exact: true }).click()
  const navigation = page.getByRole('group', {
    name: 'Dependency overview navigation',
    exact: true
  })
  await expect(navigation).toHaveAttribute('data-node-count', '3')
  await expect
    .poll(() =>
      navigation.evaluate((canvas) => {
        const context = (canvas as HTMLCanvasElement).getContext('2d')!,
          data = context.getImageData(
            0,
            0,
            (canvas as HTMLCanvasElement).width,
            (canvas as HTMLCanvasElement).height
          ).data
        let colored = 0
        for (let i = 0; i < data.length; i += 4)
          if (data[i] < 100 && data[i + 1] > 70) colored++
        return colored
      })
    )
    .toBeGreaterThan(5)
  const center = await graph.getAttribute('data-viewport-x')
  await navigation.focus()
  await navigation.press('ArrowRight')
  await expect(graph).not.toHaveAttribute('data-viewport-x', center!)
  await page
    .getByRole('button', { name: 'Collapse frontend', exact: true })
    .click()
  await expect(navigation).toHaveAttribute('data-node-count', '2')
  await page.getByRole('button', { name: 'Frontend only', exact: true }).click()
  await expect(navigation).toHaveAttribute('data-node-count', '1')
  await expect(graph).toHaveAttribute('data-source-version', version!)
  await page.getByRole('button', { name: 'Hide overview', exact: true }).click()
  await expect(navigation).toHaveCount(0)
  await page.getByRole('button', { name: 'Show overview', exact: true }).click()
  await expect(navigation).toHaveAttribute('data-node-count', '1')
  expect(errors).toEqual([])
})

test('overview pointer drag and zoom do not leak graph picks and remain responsive after resize', async ({
  page
}) => {
  await page.goto('/vanilla/composable-filters/')
  const graph = page.locator('#graph')
  await expect(graph).toHaveAttribute('data-worker-layout', 'complete')
  await page.getByRole('button', { name: 'Show overview', exact: true }).click()
  const navigation = page.getByRole('group', {
    name: 'Dependency overview navigation',
    exact: true
  })
  const picked = await graph.getAttribute('data-picked-node')
  const zoom = Number(await graph.getAttribute('data-viewport-zoom'))
  await page
    .getByRole('button', { name: 'Dependency overview: zoom in', exact: true })
    .click()
  await expect
    .poll(async () => Number(await graph.getAttribute('data-viewport-zoom')))
    .toBeGreaterThan(zoom)
  const box = (await navigation.boundingBox())!,
    center = await graph.getAttribute('data-viewport-x')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 25, box.y + box.height / 2 + 10)
  await page.mouse.up()
  await expect(graph).not.toHaveAttribute('data-viewport-x', center!)
  expect(await graph.getAttribute('data-picked-node')).toBe(picked)
  await page.setViewportSize({ width: 400, height: 720 })
  await expect(navigation).toBeVisible()
  await navigation.focus()
  await navigation.press('Home')
  await expect(navigation).toHaveAttribute('aria-disabled', 'false')
})

const appearancePath = '/react/minimap-appearance/'
const imagePattern = '**/react/minimap-appearance/overview-image.png'
const overviewName = 'Service overview navigation'

test('React overview compares all three modes, updates in place and tracks scene changes', async ({
  page
}, testInfo) => {
  const pageErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  let finishImage!: () => void
  const loadImage = new Promise<void>((resolve) => {
    finishImage = resolve
  })
  await page.route(imagePattern, async (route) => {
    await loadImage
    await route.continue()
  })
  try {
    await page.goto(appearancePath, { waitUntil: 'domcontentloaded' })
    const canvas = page.getByRole('group', { name: overviewName })
    const panel = page.getByRole('group', {
      name: 'Service overview',
      exact: true
    })
    await expect(canvas).toHaveAttribute('data-node-count', '5')
    const surface = await canvas.elementHandle()
    const dots = await canvas.evaluate((element: HTMLCanvasElement) =>
      element.toDataURL()
    )
    const mode = page.getByRole('combobox', { name: 'Nodes' })
    await mode.selectOption('graph')
    await expect
      .poll(() =>
        canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
      )
      .not.toBe(dots)
    await expect.poll(() => coloredPixels(canvas, 'small')).toBeGreaterThan(12)
    await mode.selectOption('custom')
    await expect
      .poll(() => coloredPixels(canvas, 'loading'))
      .toBeGreaterThan(10)
    expect(await coloredPixels(canvas, 'loaded')).toBe(0)
    finishImage()
    await expect
      .poll(() => coloredPixels(canvas, 'loaded'))
      .toBeGreaterThan(160)
    await panel.screenshot({ path: testInfo.outputPath('minimap-light.png') })

    await page.getByRole('button', { name: 'Dark theme' }).click()
    await expect(panel).toHaveCSS('background-color', 'rgb(17, 28, 48)')
    await expect(
      panel.getByRole('button', { name: 'Service overview: zoom in' })
    ).toHaveCSS('background-color', 'rgb(34, 55, 88)')
    expect(
      await canvas.evaluate(
        (element, original) => element === original,
        surface
      )
    ).toBe(true)
    await expect
      .poll(() => coloredPixels(canvas, 'loaded'))
      .toBeGreaterThan(160)
    await panel.screenshot({ path: testInfo.outputPath('minimap-dark.png') })

    const beforeDrag = await canvas.evaluate((element: HTMLCanvasElement) =>
      element.toDataURL()
    )
    const stage = page.getByRole('group', { name: 'Service dependencies' })
    const box = (await stage.boundingBox())!
    const x = box.x + box.width / 2 - 148 * 2.2
    const y = box.y + box.height / 2 - 74 * 2.2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x - 55, y + 28, { steps: 8 })
    await page.mouse.up()
    await expect(page.locator('.stage')).toHaveAttribute(
      'data-dragged-node',
      'web'
    )
    await expect
      .poll(() =>
        canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
      )
      .not.toBe(beforeDrag)

    await page.getByRole('button', { name: 'Collapse frontend' }).click()
    await expect(canvas).toHaveAttribute('data-node-count', '4')
    await expect.poll(() => coloredPixels(canvas, 'loaded')).toBe(0)
    await page.getByRole('button', { name: 'Collapse frontend' }).click()
    await page.getByRole('button', { name: 'Healthy services only' }).click()
    await expect(canvas).toHaveAttribute('data-node-count', '4')
    await expect(canvas).toHaveAttribute('data-edge-count', '1')
    await page.getByRole('button', { name: 'Hide overview' }).click()
    await expect(canvas).toHaveCount(0)
    await page.getByRole('button', { name: 'Show overview' }).click()
    await expect(canvas).toHaveAttribute('data-node-count', '4')
    expect(
      await canvas.evaluate(
        (element, original) => element === original,
        surface
      )
    ).toBe(false)
    expect(pageErrors).toEqual([])
  } finally {
    finishImage()
  }
})

test('React overview leaves a usable fallback after an image error', async ({
  page
}) => {
  await page.route(imagePattern, (route) => route.abort())
  await page.goto(appearancePath, { waitUntil: 'domcontentloaded' })
  const map = page.getByRole('group', { name: overviewName })
  await page.getByRole('combobox', { name: 'Nodes' }).selectOption('custom')
  await expect.poll(() => coloredPixels(map, 'error')).toBeGreaterThan(10)
  await expect(map).toHaveAttribute('aria-disabled', 'false')
  await map.focus()
  await map.press('Home')
  await expect(map).toBeFocused()
  await page.getByRole('button', { name: 'Hide overview' }).click()
  await expect(map).toHaveCount(0)
})

async function coloredPixels(
  locator: import('@playwright/test').Locator,
  color: 'loaded' | 'small' | 'loading' | 'error'
): Promise<number> {
  return locator.evaluate((canvas: HTMLCanvasElement, color) => {
    const context = canvas.getContext('2d')!
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
    let count = 0
    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i]
      const g = pixels[i + 1]
      const b = pixels[i + 2]
      if (
        (color === 'loaded' &&
          r < 25 &&
          g >= 130 &&
          g <= 160 &&
          b >= 128 &&
          b <= 155) ||
        (color === 'small' &&
          r > 175 &&
          r < 235 &&
          g < 85 &&
          b >= 100 &&
          b < 150) ||
        (color === 'loading' &&
          r > 83 &&
          r < 121 &&
          g > 110 &&
          g < 146 &&
          b > 133 &&
          b < 178) ||
        (color === 'error' && r > 140 && r < 210 && g < 65 && b > 41 && b < 85)
      )
        count++
    }
    return count
  }, color)
}
