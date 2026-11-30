import { expect, test, type Page } from '@playwright/test'

interface State {
  viewport: {
    width: number
    height: number
    zoom: number
    center: { x: number; y: number }
  }
  measurements: { id: string; width: number; height: number }[]
  nodes: { id: string; position: { x: number; y: number } }[]
  sourceVersion: number
  selected: string[]
  mounts: number
  cleanups: number
}
async function state(page: Page): Promise<State> {
  return JSON.parse((await page.locator('#status').getAttribute('data-state'))!)
}
function card(page: Page, id: string) {
  return page.locator(`[data-graphora-html-node="${id}"]`)
}
async function aligned(page: Page, id: string) {
  const current = await state(page)
  const measurement = current.measurements.find((item) => item.id === id)!
  const node = current.nodes.find((item) => item.id === id)!
  const box = (await card(page, id).boundingBox())!,
    graph = (await page.locator('#graph').boundingBox())!
  const expectedX =
    graph.x +
    current.viewport.width / 2 +
    (node.position.x - current.viewport.center.x) * current.viewport.zoom
  const expectedY =
    graph.y +
    current.viewport.height / 2 +
    (node.position.y - current.viewport.center.y) * current.viewport.zoom
  return Math.max(
    Math.abs(box.width / current.viewport.zoom - measurement.width),
    Math.abs(box.height / current.viewport.zoom - measurement.height),
    Math.abs(box.x + box.width / 2 - expectedX),
    Math.abs(box.y + box.height / 2 - expectedY)
  )
}

test('keeps HTML cards aligned through a live Canvas DPR change and releases the watcher', async ({
  page,
  browserName
}) => {
  test.skip(browserName !== 'chromium', 'Device metrics use Chromium CDP.')
  await page.addInitScript(() => {
    const matchMedia = window.matchMedia.bind(window)
    const counts = { active: 0 }
    Object.defineProperty(window, 'dprWatchCounts', { value: counts })
    window.matchMedia = (query) => {
      const media = matchMedia(query)
      if (!query.startsWith('(resolution:')) return media
      const add = media.addEventListener.bind(media)
      const remove = media.removeEventListener.bind(media)
      media.addEventListener = (...args: Parameters<typeof add>) => {
        if (args[0] === 'change') counts.active++
        add(...args)
      }
      media.removeEventListener = (...args: Parameters<typeof remove>) => {
        if (args[0] === 'change') counts.active--
        remove(...args)
      }
      return media
    }
  })
  await page.setViewportSize({ width: 1000, height: 760 })
  await page.goto('/react/html-nodes/')
  await expect(card(page, 'api')).toBeVisible()
  await expect.poll(() => aligned(page, 'api')).toBeLessThan(1)
  const initial = await state(page)
  const canvas = page.locator(
    '#graph canvas[data-graphora-renderer="canvas-2d"]'
  )
  const activeWatchers = () =>
    page.evaluate(
      () =>
        (window as Window & { dprWatchCounts?: { active: number } })
          .dprWatchCounts?.active
    )
  const cdp = await page.context().newCDPSession(page)
  for (const ratio of [1, 2, 1]) {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1000,
      height: 760,
      deviceScaleFactor: ratio,
      mobile: false
    })
    // Refresh Chromium's media queries after setting DPR via CDP.
    await page.emulateMedia({ colorScheme: ratio === 2 ? 'dark' : 'light' })
    await expect(canvas).toHaveAttribute(
      'width',
      String(Math.round(initial.viewport.width * ratio))
    )
    await expect(canvas).toHaveAttribute(
      'height',
      String(Math.round(initial.viewport.height * ratio))
    )
    const background = await canvas.evaluate((surface: HTMLCanvasElement) =>
      Array.from(
        surface
          .getContext('2d')!
          .getImageData(surface.width - 1, surface.height - 1, 1, 1).data
      )
    )
    expect(background[3]).toBe(255)
    expect(await activeWatchers()).toBe(1)
    expect((await state(page)).viewport).toEqual(initial.viewport)
    await expect.poll(() => aligned(page, 'api')).toBeLessThan(1)
  }
  await page.locator('#destroy').click()
  await expect(canvas).toHaveCount(0)
  expect(await activeWatchers()).toBe(0)
})

test('React cards measure real content, preserve input/zoom state and export canonical fallback rectangles', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/react/html-nodes/')
  await expect(page.locator('[data-graphora-html-node]')).toHaveCount(2)
  await expect(card(page, 'api')).toBeVisible()
  await expect.poll(() => aligned(page, 'api')).toBeLessThan(1)
  const initial = await state(page)
  const initialHeight = initial.measurements.find(
    (item) => item.id === 'api'
  )!.height
  const note = card(page, 'api').getByRole('textbox', { name: 'api note' })
  await note.fill('app-only draft')
  await note.hover()
  await page.mouse.wheel(0, 250)
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      )
  )
  expect((await state(page)).viewport.zoom).toBe(initial.viewport.zoom)
  expect((await state(page)).sourceVersion).toBe(initial.sourceVersion)
  await card(page, 'api').getByRole('button', { name: 'Details' }).click()
  await expect
    .poll(
      async () =>
        (await state(page)).measurements.find((item) => item.id === 'api')!
          .height
    )
    .toBeGreaterThan(initialHeight + 60)
  await expect.poll(() => aligned(page, 'api')).toBeLessThan(1)
  const dimensions = (await state(page)).measurements
  await page.getByRole('button', { name: 'Toggle zoom' }).click()
  await expect.poll(async () => (await state(page)).viewport.zoom).toBe(1.5)
  await expect.poll(() => aligned(page, 'api')).toBeLessThan(1)
  expect((await state(page)).measurements).toEqual(dimensions)
  await expect(note).toHaveValue('app-only draft')
  await page.setViewportSize({ width: 850, height: 850 })
  const exportButton = page.getByRole('button', {
    name: 'Export fallback bitmap'
  })
  // Resizing can move a card under the pointer. Let it return to its neutral
  // bounds after moving the pointer to the export control.
  await exportButton.hover()
  const surfaceWidth = await page
    .locator('#graph')
    .evaluate((surface) => surface.clientWidth)
  await expect
    .poll(async () => (await state(page)).viewport.width)
    .toBe(surfaceWidth)
  await expect
    .poll(async () => (await state(page)).measurements)
    .toEqual(dimensions)
  await expect.poll(() => aligned(page, 'api')).toBeLessThan(1)
  await expect.poll(() => aligned(page, 'worker')).toBeLessThan(1)
  await exportButton.evaluate((element: HTMLButtonElement) => {
    // Compare the PNG with the live pixels at activation. A later animation
    // frame can independently update hover or measurements.
    element.addEventListener(
      'click',
      () => {
        const canvas =
          document.querySelector<HTMLCanvasElement>('#graph canvas')!
        element.dataset.canvasAtExport = canvas.toDataURL()
      },
      { once: true }
    )
  })
  await exportButton.click()
  await expect(page.locator('#download')).toHaveAttribute(
    'data-omitted',
    'measured-cards'
  )
  const canvasAtExport = await exportButton.getAttribute(
    'data-canvas-at-export'
  )
  expect(canvasAtExport).toMatch(/^data:image\/png;base64,/)
  await expect(page.locator('#download')).toHaveAttribute(
    'href',
    canvasAtExport!
  )
  const fallback = await page.locator('#graph canvas').evaluate(
    (element, current) => {
      const canvas = element as HTMLCanvasElement,
        node = current.nodes.find((item) => item.id === 'api')!
      const ratio = canvas.width / canvas.clientWidth
      const x =
        current.viewport.width / 2 +
        (node.position.x - current.viewport.center.x) * current.viewport.zoom
      const y =
        current.viewport.height / 2 +
        (node.position.y - current.viewport.center.y) * current.viewport.zoom
      return [
        ...canvas.getContext('2d')!.getImageData(x * ratio, y * ratio, 1, 1)
          .data
      ]
    },
    await state(page)
  )
  expect(fallback).toEqual([37, 99, 235, 255])
  expect(errors).toEqual([])
})

test('filter/remount/reused IDs and offscreen virtualization release React roots without stale measurements', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/react/html-nodes/')
  await expect(card(page, 'api')).toBeVisible()
  await card(page, 'api').getByRole('textbox').focus()
  await page
    .getByRole('button', { name: 'Filter API', exact: true })
    .evaluate((button: HTMLButtonElement) => button.click())
  await expect(card(page, 'api')).toHaveCount(0)
  await expect(
    page.getByRole('group', { name: 'Graph detail cards', exact: true })
  ).toBeFocused()
  expect(
    (await state(page)).measurements.some((item) => item.id === 'api')
  ).toBe(true)
  await page.getByRole('button', { name: 'Filter API', exact: true }).click()
  await expect(card(page, 'api')).toBeVisible()
  await page.getByRole('button', { name: 'Pan to distant node' }).click()
  await expect(card(page, 'api')).toHaveCount(0)
  await expect(card(page, 'worker')).toHaveCount(0)
  await expect(card(page, 'far')).toBeVisible()
  await expect.poll(async () => (await state(page)).measurements.length).toBe(3)
  await page.getByRole('button', { name: 'Reset camera' }).click()
  await expect(card(page, 'api')).toBeVisible()
  await expect(card(page, 'far')).toHaveCount(0)
  await card(page, 'api').getByRole('textbox').fill('stale draft')
  await page.getByRole('button', { name: 'Recreate API' }).click()
  await expect(card(page, 'api')).toContainText('API replacement')
  await expect(card(page, 'api').getByRole('textbox')).toHaveValue('')
  await expect.poll(() => aligned(page, 'api')).toBeLessThan(1)
  for (let index = 0; index < 3; index++) {
    await page.getByRole('button', { name: 'Remount cards' }).click()
    await expect(page.locator('[data-graphora-html-node]')).toHaveCount(2)
    await expect(card(page, 'api')).toBeVisible()
    await expect
      .poll(async () => {
        const current = await state(page)
        return current.mounts - current.cleanups
      })
      .toBe(2)
  }
  await page.getByRole('button', { name: 'Destroy graph' }).click()
  await expect(
    page.locator(
      '#graph canvas, [data-graphora-html-node], [data-graphora-layer]'
    )
  ).toHaveCount(0)
  expect(await page.locator('#status').getAttribute('data-cleanup-count')).toBe(
    await page.locator('#status').getAttribute('data-mount-count')
  )
  expect(errors).toEqual([])
})

test('vanilla cards share measurement, important-item LOD and size-aware layout behavior', async ({
  page
}) => {
  await page.goto('/react/html-nodes/')
  await expect(card(page, 'api')).toBeVisible()
  await page.getByRole('button', { name: 'Use vanilla cards' }).click()
  await expect(card(page, 'api')).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Use React cards' })
  ).toBeVisible()
  await card(page, 'api').getByRole('button', { name: 'Inspect' }).click()
  await expect.poll(async () => (await state(page)).selected).toEqual(['api'])
  await page.getByRole('button', { name: 'Reduce detail' }).click()
  await expect(card(page, 'api')).toBeVisible()
  await expect(card(page, 'worker')).toHaveCount(0)
  await page.getByRole('button', { name: 'Clear selection' }).click()
  await expect(page.locator('[data-graphora-html-node]')).toHaveCount(0)
  expect((await state(page)).measurements.length).toBeGreaterThanOrEqual(2)
  await page.getByRole('button', { name: 'Reduce detail' }).click()
  await expect(card(page, 'api')).toBeVisible()
  await page.getByRole('button', { name: 'Measured layout' }).click()
  await expect
    .poll(async () => (await state(page)).sourceVersion)
    .toBeGreaterThan(1)
  await expect.poll(() => aligned(page, 'api')).toBeLessThan(1)
  const current = await state(page)
  const api = current.nodes.find((node) => node.id === 'api')!,
    worker = current.nodes.find((node) => node.id === 'worker')!
  const apiSize = current.measurements.find((node) => node.id === 'api')!,
    workerSize = current.measurements.find((node) => node.id === 'worker')!
  expect(worker.position.x - api.position.x).toBeGreaterThanOrEqual(
    (apiSize.width + workerSize.width) / 2
  )
  expect(
    await page.locator('[data-graphora-html-node]').count()
  ).toBeLessThanOrEqual(2)
})
