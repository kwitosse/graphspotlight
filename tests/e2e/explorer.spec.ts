import { expect, test, type Page } from '@playwright/test'
import workspace from '../../examples/react/explorer/src/workspace-dependencies.json' with { type: 'json' }

async function openExplorer(page: Page) {
  await page.goto('/react/explorer/')
  await expect(
    page.getByRole('heading', { name: 'Explore service dependencies' })
  ).toBeVisible()
  await expect(page.locator('canvas')).toBeVisible()
}

test('find a service, inspect a dependency, navigate to its neighbor and reset', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await openExplorer(page)
  await page.getByLabel('Find a component', { exact: true }).fill('orders')
  await page
    .locator('.component-list')
    .getByRole('button', { name: /^Orders/ })
    .click()
  await expect(
    page.getByRole('heading', { name: 'Orders', exact: true })
  ).toBeVisible()
  await page
    .getByRole('button', {
      name: 'Inspect connection to Payments',
      exact: true
    })
    .click()
  await expect(
    page.getByRole('heading', { name: 'Connection', exact: true })
  ).toBeVisible()
  await expect(page.getByLabel('Selection details')).toContainText(
    'Authorize a payment'
  )
  await page
    .getByRole('button', { name: 'Inspect Payments', exact: true })
    .click()
  await expect(
    page.getByRole('heading', { name: 'Payments', exact: true })
  ).toBeVisible()
  await page.getByRole('button', { name: 'Reset view', exact: true }).click()
  await expect(
    page.getByLabel('Find a component', { exact: true })
  ).toHaveValue('')
  await expect(page.locator('.canvas-footer')).toContainText(
    '12 components · 19 connections'
  )
  await expect(
    page.getByRole('heading', { name: 'Follow a dependency' })
  ).toBeVisible()
  expect(errors).toEqual([])
})

test('filters remove endpoints, clear hidden selection and recover from an empty view', async ({
  page
}) => {
  await openExplorer(page)
  await page.getByRole('button', { name: 'Explore Orders' }).click()
  await page.getByRole('checkbox', { name: 'Service', exact: true }).uncheck()
  await expect(
    page.getByRole('heading', { name: 'Follow a dependency' })
  ).toBeVisible()
  await expect(page.locator('.canvas-footer')).toContainText(
    '5 components · 1 connections'
  )
  for (const name of ['Client', 'Data store', 'Messaging'])
    await page.getByRole('checkbox', { name, exact: true }).uncheck()
  await expect(page.getByText('All component types are hidden.')).toBeVisible()
  await page.getByRole('button', { name: 'Show all components' }).click()
  await expect(page.locator('.canvas-footer')).toContainText(
    '12 components · 19 connections'
  )
  await page
    .getByLabel('Find a component', { exact: true })
    .fill('not-a-component')
  await expect(
    page.getByText('No matching components.', { exact: true })
  ).toBeVisible()
  await page.getByRole('button', { name: 'Clear search and filters' }).click()
  await expect(page.locator('.component-list button')).toHaveCount(12)
})

test('layout switching, real edge picking, wheel zoom and keyboard navigation', async ({
  page
}) => {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await openExplorer(page)
  await page.getByLabel('Layout', { exact: true }).selectOption('grid')
  await page.getByRole('button', { name: 'Fit graph', exact: true }).click()
  const canvas = page.locator('canvas')
  const box = (await canvas.boundingBox())!
  const zoom =
    Number(
      (await page.getByLabel('Zoom level').textContent())!.replace('%', '')
    ) / 100
  // Pick the unambiguous Storefront → API Gateway segment in the top grid row.
  // The rendered-extent fit frames labels too, so the scene center sits a few
  // pixels off the world origin; probe a short vertical span over the segment.
  const connection = page.getByRole('heading', {
    name: 'Connection',
    exact: true
  })
  for (const dy of [0, -4, 4, -8, 8, -12, 12, -16, 16, -20, 20, -24, 24]) {
    await page.mouse.click(
      box.x + box.width / 2 - 155 * zoom,
      box.y + box.height / 2 - 120 * zoom + dy
    )
    const picked = await connection
      .waitFor({ state: 'visible', timeout: 400 })
      .then(
        () => true,
        () => false
      )
    if (picked) break
  }
  await expect(connection).toBeVisible()
  await expect(page.locator('.connection-title')).toHaveText(
    'Storefront → API Gateway'
  )
  const before = await page.getByLabel('Zoom level').textContent()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.wheel(0, -180)
  await expect(page.getByLabel('Zoom level')).not.toHaveText(before!)
  await page.locator('.graph-surface').focus()
  const pixels = await canvas.evaluate((element: HTMLCanvasElement) =>
    element.toDataURL()
  )
  await page.keyboard.press('ArrowRight')
  await expect
    .poll(() =>
      canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
    )
    .not.toBe(pixels)
  await page.keyboard.press('Escape')
  await expect(
    page.getByRole('heading', { name: 'Follow a dependency' })
  ).toBeVisible()
  const beforeHierarchical = await canvas.evaluate(
    (element: HTMLCanvasElement) => element.toDataURL()
  )
  await page.getByLabel('Layout', { exact: true }).selectOption('hierarchical')
  await expect(page.getByLabel('Layout', { exact: true })).toHaveValue(
    'hierarchical'
  )
  await expect
    .poll(() =>
      canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
    )
    .not.toBe(beforeHierarchical)
  await page.getByLabel('Layout', { exact: true }).selectOption('circular')
  await page.getByLabel('Layout', { exact: true }).selectOption('force')
  await expect(canvas).toBeVisible()
  expect(errors).toEqual([])
})

test('mobile controls and keyboard component selection remain usable', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openExplorer(page)
  await page.getByLabel('Find a component', { exact: true }).fill('orders')
  const result = page
    .locator('.component-list')
    .getByRole('button', { name: /^Orders/ })
  await result.focus()
  await page.keyboard.press('Enter')
  await expect(
    page.getByRole('heading', { name: 'Orders', exact: true })
  ).toBeVisible()
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)
  await page.getByRole('button', { name: 'Reset view', exact: true }).click()
  await expect(
    page.getByLabel('Find a component', { exact: true })
  ).toHaveValue('')
})

test('dragged nodes and camera survive filtering until an explicit reset', async ({
  page
}) => {
  await openExplorer(page)
  const canvas = page.locator('canvas')
  await expect(page.getByLabel('Layout', { exact: true })).toHaveValue(
    'service-map'
  )
  const beforeGrid = await canvas.evaluate((element: HTMLCanvasElement) =>
    element.toDataURL()
  )
  await page.getByLabel('Layout', { exact: true }).selectOption('grid')
  await expect
    .poll(() =>
      canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
    )
    .not.toBe(beforeGrid)
  await page.getByRole('button', { name: 'Fit graph', exact: true }).click()
  const box = (await canvas.boundingBox())!
  const zoomText = await page.getByLabel('Zoom level').textContent()
  const zoom = Number(zoomText!.replace('%', '')) / 100
  const start = {
    x: box.x + box.width / 2 - 232.5 * zoom,
    y: box.y + box.height / 2 - 120 * zoom
  }
  const moved = { x: start.x + 70, y: start.y + 45 }

  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(moved.x, moved.y, { steps: 4 })
  await page.mouse.up()
  const storefrontBodyIsAtMovedPoint = () =>
    canvas.evaluate((element: HTMLCanvasElement, point) => {
      const bounds = element.getBoundingClientRect()
      const pixel = element
        .getContext('2d')!
        .getImageData(
          Math.round((point.x - bounds.left) * (element.width / bounds.width)),
          Math.round((point.y - bounds.top) * (element.height / bounds.height)),
          1,
          1
        ).data
      return pixel[0] === 12 && pixel[1] === 12 && pixel[2] === 9
    }, moved)

  await page.getByRole('checkbox', { name: 'Client', exact: true }).uncheck()
  await expect(page.getByLabel('Zoom level')).toHaveText(zoomText!)
  await expect(page.locator('.canvas-footer')).toContainText(
    '11 components · 18 connections'
  )
  await expect.poll(storefrontBodyIsAtMovedPoint).toBe(false)
  await page.getByRole('checkbox', { name: 'Client', exact: true }).check()
  await expect(page.getByLabel('Zoom level')).toHaveText(zoomText!)
  await expect(page.locator('.canvas-footer')).toContainText(
    '12 components · 19 connections'
  )
  await expect.poll(storefrontBodyIsAtMovedPoint).toBe(true)

  await page.mouse.click(moved.x, moved.y)
  await expect(
    page.getByRole('heading', { name: 'Storefront', exact: true })
  ).toBeVisible()

  await page.getByRole('button', { name: 'Reset view', exact: true }).click()
  await expect(page.getByLabel('Layout', { exact: true })).toHaveValue(
    'service-map'
  )
})

test('traces paths, reports filtered and missing paths, and highlights neighborhoods', async ({
  page
}, testInfo) => {
  await openExplorer(page)
  await page.getByText('Trace a path', { exact: true }).click()
  await page.getByLabel('Path source').selectOption('storefront')
  await page.getByLabel('Path target').selectOption('postgres')
  await page.getByRole('button', { name: 'Show directed path' }).click()
  await expect(page.locator('.highlight-result li')).toHaveText([
    'Storefront',
    'API Gateway',
    'Orders',
    'PostgreSQL'
  ])
  await page.getByText('Trace a path', { exact: true }).click()
  await page.screenshot({
    path: testInfo.outputPath('path-highlight-desktop.png'),
    fullPage: true
  })

  await page.getByRole('checkbox', { name: 'Data store' }).uncheck()
  await page.getByText('Trace a path', { exact: true }).click()
  await page.getByRole('button', { name: 'Show directed path' }).click()
  await expect(page.locator('.highlight-result')).toContainText(
    'Show both endpoint component types'
  )

  await page.getByRole('checkbox', { name: 'Data store' }).check()
  await page.getByLabel('Path source').selectOption('postgres')
  await page.getByLabel('Path target').selectOption('storefront')
  await page.getByRole('button', { name: 'Show directed path' }).click()
  await expect(page.locator('.highlight-result')).toContainText(
    'No directed path'
  )

  await page.getByText('Trace a path', { exact: true }).click()
  await page.getByRole('button', { name: 'Explore Orders' }).click()
  await page.getByRole('button', { name: 'Highlight direct relations' }).click()
  await expect(page.locator('.highlight-result')).toContainText(
    '5 direct relations highlighted.'
  )
})

test('keeps path exploration and graph visible on mobile', async ({
  page
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openExplorer(page)
  await page.getByLabel('Find a component', { exact: true }).fill('orders')
  await page.getByRole('button', { name: 'Orders Service' }).click()
  await page.getByRole('link', { name: 'View Orders details' }).press('Enter')
  await expect(page.getByLabel('Selection details')).toBeFocused()
  await page.getByRole('link', { name: 'Back to graph' }).press('Enter')
  await expect(
    page.getByRole('region', { name: 'Graph exploration' })
  ).toBeFocused()
  await page.getByText('Trace a path', { exact: true }).click()
  const form = await page.locator('.path-tools-popover').boundingBox()
  const canvas = await page.locator('canvas').boundingBox()
  expect(form).not.toBeNull()
  expect(canvas).not.toBeNull()
  expect(form!.y + form!.height).toBeLessThanOrEqual(canvas!.y)
  await page.getByLabel('Path target').selectOption('events')
  await page.getByRole('button', { name: 'Show directed path' }).click()
  await page.getByText('Trace a path', { exact: true }).click()
  await expect(page.locator('canvas')).toBeVisible()
  await expect(page.locator('.highlight-result li')).toHaveText([
    'Storefront',
    'API Gateway',
    'Orders',
    'Event Bus'
  ])
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)
  await page.screenshot({
    path: testInfo.outputPath('path-highlight-mobile.png'),
    fullPage: true
  })
})

test('real workspace showcase follows declared manifests through layout and reset', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await openExplorer(page)
  await page.getByRole('link', { name: 'Real workspace showcase' }).click()
  await expect(page.getByLabel('Dataset provenance')).toContainText(
    `${workspace.packages.length} actual packages · ${workspace.dependencies.length} declared dependencies · MIT`
  )
  await expect(page.getByLabel('Dataset provenance')).toContainText(
    /sha256:[a-f0-9]{64}/
  )
  await page
    .getByLabel('Find a component', { exact: true })
    .fill('@graphspotlight/react')
  await page
    .locator('.component-list')
    .getByRole('button', { name: '@graphspotlight/react Package', exact: true })
    .click()
  await page
    .getByRole('button', {
      name: 'Inspect connection to @graphspotlight/engine',
      exact: true
    })
    .click()
  await expect(page.getByLabel('Selection details')).toContainText(
    '@graphspotlight/react declares @graphspotlight/engine in dependencies.'
  )
  await expect(page.getByLabel('Selection details')).toContainText(
    'workspace:*'
  )
  await page
    .getByRole('button', {
      name: 'Inspect @graphspotlight/engine',
      exact: true
    })
    .click()
  await expect(page.getByLabel('Selection details')).toContainText('0.0.0')
  await expect(page.getByLabel('Selection details')).toContainText('MIT')
  await expect(
    page.getByLabel('Selection details').getByRole('link', {
      name: 'packages/engine/package.json',
      exact: true
    })
  ).toHaveAttribute('href', /blob\/main\/packages\/engine\/package.json$/)
  await page.getByText('Trace a path', { exact: true }).click()
  await page.getByRole('button', { name: 'Show directed path' }).click()
  await expect(page.locator('.highlight-result li')).toHaveText([
    '@graphspotlight/react',
    '@graphspotlight/core'
  ])
  await page.getByLabel('Layout', { exact: true }).selectOption('hierarchical')
  await page.getByRole('button', { name: 'Fit graph', exact: true }).click()
  await page.getByRole('button', { name: 'Reset view', exact: true }).click()
  await expect(
    page.getByLabel('Find a component', { exact: true })
  ).toHaveValue('')
  await expect(page.getByLabel('Layout', { exact: true })).toHaveValue('force')
  await expect(page.locator('.canvas-footer')).toContainText(
    `${workspace.packages.length} components · ${workspace.dependencies.length} connections`
  )
  await expect(
    page.getByRole('heading', { name: 'Follow a dependency' })
  ).toBeVisible()
  expect(errors).toEqual([])
})

test('search highlights matching components on the canvas and a selected connection keeps its arrow', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await openExplorer(page)
  const canvas = page.locator('canvas')
  const status = page.locator('#result-count')
  await expect(status).toHaveText('12 matching components')
  await page.waitForTimeout(300)
  const plain = await canvas.evaluate((element: HTMLCanvasElement) =>
    element.toDataURL()
  )

  await page.getByLabel('Find a component', { exact: true }).fill('orders')
  await expect(status).toHaveText(
    '2 matching components · highlighted in the graph'
  )
  await expect
    .poll(() =>
      canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
    )
    .not.toBe(plain)
  const searched = await canvas.evaluate((element: HTMLCanvasElement) =>
    element.toDataURL()
  )

  await page
    .locator('.component-list')
    .getByRole('button', { name: /^Orders/ })
    .click()
  await page
    .getByRole('button', {
      name: 'Inspect connection to Payments',
      exact: true
    })
    .click()
  await expect(
    page.getByRole('heading', { name: 'Connection', exact: true })
  ).toBeVisible()
  await expect
    .poll(() =>
      canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
    )
    .not.toBe(searched)

  // An explicit path trace takes over from search and selection, and the
  // search status says so instead of claiming the canvas shows the matches.
  await page.getByText('Trace a path', { exact: true }).click()
  await page.getByRole('button', { name: 'Show directed path' }).click()
  await expect(page.locator('.highlight-result')).toContainText(
    'components in the directed path'
  )
  await expect(status).toHaveText(
    '2 matching components · clear the highlight to see them in the graph'
  )
  await page.getByLabel('Find a component', { exact: true }).fill('')
  await expect(status).toHaveText('12 matching components')
  expect(errors).toEqual([])
})

test('the service map follows the panel until the camera is moved', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await openExplorer(page)
  const zoom = page.getByLabel('Zoom level')
  const percent = async () =>
    Number((await zoom.textContent())!.replace('%', ''))
  await expect.poll(percent).toBeGreaterThan(100)
  const initial = await percent()
  await page.setViewportSize({ width: 1020, height: 780 })
  await expect.poll(percent).toBeLessThan(initial)
  await page.getByRole('button', { name: 'Zoom in' }).click()
  const manual = await percent()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect
    .poll(async () => (await page.locator('canvas').boundingBox())!.width)
    .toBeLessThan(390)
  await expect.poll(percent).toBe(manual)
  await page.getByRole('button', { name: 'Fit graph' }).click()
  await expect.poll(percent).toBeLessThan(manual)
  const mobile = await percent()
  await page.setViewportSize({ width: 1440, height: 1000 })
  await expect.poll(percent).toBe(initial)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(percent).toBe(mobile)
})
