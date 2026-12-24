import { expect, test, type Locator, type Page } from '@playwright/test'

test.use({
  hasTouch: true,
  isMobile: true,
  viewport: { width: 390, height: 844 }
})

type TouchReceipt = {
  trusted: boolean
  pointerType: string
  target: string
  x: number
  y: number
}

async function observeTouch(page: Page) {
  const events: TouchReceipt[] = []
  await page.exposeBinding(
    '__recordCoreTouch',
    (_source, event: TouchReceipt) => {
      events.push(event)
    }
  )
  await page.addInitScript(() => {
    document.addEventListener(
      'pointerdown',
      (event) => {
        const target = event.target as Element
        const record = (
          window as unknown as {
            __recordCoreTouch: (receipt: TouchReceipt) => Promise<void>
          }
        ).__recordCoreTouch
        void record({
          trusted: event.isTrusted,
          pointerType: event.pointerType,
          target: target.outerHTML.slice(0, 350),
          x: event.clientX,
          y: event.clientY
        })
      },
      true
    )
  })
  return events
}

async function tap(control: Locator, events: TouchReceipt[]) {
  await control.scrollIntoViewIfNeeded()
  const box = (await control.boundingBox())!
  expect(
    await control.evaluate(
      (element, point) =>
        element.contains(document.elementFromPoint(point.x, point.y)),
      { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    )
  ).toBe(true)
  const targetHTML = await control.evaluate((element) => element.outerHTML)
  const before = events.length
  await control.tap()
  await expect.poll(() => events.length).toBeGreaterThan(before)
  expect(events[before]).toMatchObject({ trusted: true, pointerType: 'touch' })
  expect(targetHTML).toContain(events[before].target)
}

async function visibleCanvas(page: Page) {
  const canvas = page.locator('canvas')
  await canvas.scrollIntoViewIfNeeded()
  const geometry = await canvas.evaluate((element) => {
    const box = element.getBoundingClientRect()
    const visible = {
      left: Math.max(0, box.left),
      right: Math.min(innerWidth, box.right),
      top: Math.max(0, box.top),
      bottom: Math.min(innerHeight, box.bottom)
    }
    const candidates = []
    for (let y = visible.top + 55; y < visible.bottom - 55; y += 30)
      for (let x = visible.left + 55; x < visible.right - 55; x += 30)
        if (
          [-35, 0, 35].every(
            (dx) => document.elementFromPoint(x + dx, y) === element
          )
        )
          candidates.push({ x, y })
    return {
      box: box.toJSON(),
      visible,
      point: candidates[Math.floor(candidates.length / 2)],
      panel: document
        .querySelector('.path-tools-popover')
        ?.getBoundingClientRect()
        .toJSON()
    }
  })
  expect(geometry.visible.right - geometry.visible.left).toBeGreaterThan(180)
  expect(geometry.visible.bottom - geometry.visible.top).toBeGreaterThan(160)
  expect(geometry.point).toBeDefined()
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(page.viewportSize()!.width)
  return geometry
}

test('Explorer inspector and open path panel leave actual graph touch usable at narrow and tablet widths', async ({
  browser
}, testInfo) => {
  test.skip(
    test.info().project.name !== 'chromium',
    'Needs the Chromium DevTools protocol.'
  )
  test.setTimeout(90_000)
  for (const width of [320, 390, 768]) {
    const context = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      hasTouch: true,
      isMobile: true,
      viewport: { width, height: 960 }
    })
    const page = await context.newPage()
    const events = await observeTouch(page)
    await page.goto('/react/explorer/')
    await tap(
      page.getByRole('link', { name: 'Real workspace showcase', exact: true }),
      events
    )
    const search = page.getByLabel('Find a component', { exact: true })
    await tap(search, events)
    await search.fill('@graphspotlight/react')
    await tap(
      page.locator('.component-list').getByRole('button', {
        name: '@graphspotlight/react Package',
        exact: true
      }),
      events
    )
    await tap(
      page.getByRole('button', {
        name: 'Inspect connection to @graphspotlight/engine',
        exact: true
      }),
      events
    )
    const inspector = page.getByLabel('Selection details')
    await expect(inspector).toContainText(
      '@graphspotlight/react declares @graphspotlight/engine'
    )
    const summary = page.getByText('Trace a path', { exact: true })
    await tap(summary, events)
    await expect(page.locator('.path-tools')).toHaveAttribute('open', '')
    await tap(
      page.getByRole('button', { name: 'Show directed path', exact: true }),
      events
    )
    await expect(page.locator('.highlight-result li')).toHaveText([
      '@graphspotlight/react',
      '@graphspotlight/core'
    ])
    const source = await page
      .getByLabel('Path source', { exact: true })
      .inputValue()
    const target = await page
      .getByLabel('Path target', { exact: true })
      .inputValue()
    const geometry = await visibleCanvas(page)
    const beforeZoom = await page.getByLabel('Zoom level').textContent()
    const beforeEvents = events.length
    const session = await context.newCDPSession(page)
    const { x, y } = geometry.point!
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [
        { x: x - 35, y, id: 1 },
        { x: x + 35, y, id: 2 }
      ]
    })
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        { x: x - 50, y, id: 1 },
        { x: x + 50, y, id: 2 }
      ]
    })
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: []
    })
    await expect(page.getByLabel('Zoom level')).not.toHaveText(beforeZoom!)
    await expect
      .poll(() => events.length)
      .toBeGreaterThanOrEqual(beforeEvents + 2)
    for (const event of events.slice(beforeEvents)) {
      expect(event).toMatchObject({ trusted: true, pointerType: 'touch' })
      expect(event.target).toMatch(/^<canvas /)
    }
    await expect(page.getByLabel('Path source', { exact: true })).toHaveValue(
      source
    )
    await expect(page.getByLabel('Path target', { exact: true })).toHaveValue(
      target
    )
    await expect(search).toHaveValue('@graphspotlight/react')
    await expect(inspector).toContainText(
      '@graphspotlight/react declares @graphspotlight/engine'
    )
    await expect(page.locator('.path-tools')).toHaveAttribute('open', '')
    await page.screenshot({
      path: testInfo.outputPath(`explorer-open-touch-${width}.png`),
      fullPage: true
    })
    await tap(summary, events)
    await expect(page.locator('.path-tools')).not.toHaveAttribute('open', '')
    await tap(
      page.getByRole('button', { name: 'Reset view', exact: true }),
      events
    )
    await expect(search).toHaveValue('')
    await expect(
      page.getByRole('heading', { name: 'Follow a dependency' })
    ).toBeVisible()
    await testInfo.attach(`explorer-touch-${width}.json`, {
      body: JSON.stringify({ width, geometry, beforeZoom, events }, null, 2),
      contentType: 'application/json'
    })
    await session.detach()
    await context.close()
  }
})

test('Gallery catalog search, filter and recovery accept actual touch at390', async ({
  page
}, testInfo) => {
  const events = await observeTouch(page)
  await page.goto('/gallery/')
  const search = page.getByRole('searchbox', { name: 'Search examples' })
  await tap(search, events)
  await search.fill('dependency')
  const react = page.getByRole('button', { name: 'React', exact: true })
  await tap(react, events)
  await expect(react).toHaveAttribute('aria-pressed', 'true')
  expect(await page.locator('[data-example-id]').count()).toBeGreaterThan(0)
  await search.fill('absent-example-touch-check')
  await expect(page.locator('[data-example-id]')).toHaveCount(0)
  await tap(page.getByRole('button', { name: 'Reset filters' }), events)
  await expect(search).toHaveValue('')
  await expect(
    page.getByRole('button', { name: 'All', exact: true })
  ).toHaveAttribute('aria-pressed', 'true')
  expect(await page.locator('[data-example-id]').count()).toBeGreaterThan(1)
  await page.screenshot({
    path: testInfo.outputPath('gallery-touch.png')
  })
  await testInfo.attach('gallery-touch.json', {
    body: JSON.stringify({ events }, null, 2),
    contentType: 'application/json'
  })
})

test.describe('320px touch viewport', () => {
  test.use({ viewport: { width: 320, height: 960 } })

  test('CSV mapping and import retain form ownership under actual touch at320', async ({
    page,
    browser
  }, testInfo) => {
    const events = await observeTouch(page)
    await page.goto('/vanilla/csv-import/')
    const nodes = page.getByLabel('Node table', { exact: true })
    const csv = 'id,label\na,Touch Gateway\nb,Touch Worker'
    await tap(nodes, events)
    await nodes.fill(csv)
    const edges = page.getByLabel('Edge table', { exact: true })
    await tap(edges, events)
    await edges.fill('source,target\na,b')
    await tap(
      page.getByRole('button', { name: 'Read columns', exact: true }),
      events
    )
    await expect(
      page.getByRole('combobox', { name: 'Node label', exact: true })
    ).toHaveValue('label')
    await tap(
      page.getByRole('button', { name: 'Import graph', exact: true }),
      events
    )
    await expect(page.locator('#status')).toHaveText(
      'Imported 2 nodes and 1 edge.'
    )
    await expect(page.locator('#graph')).toHaveAttribute(
      'data-node-ids',
      '["a","b"]'
    )
    await expect(nodes).toHaveValue(csv)
    await expect(edges).toHaveValue('source,target\na,b')
    const geometry = await visibleCanvas(page)
    await page.screenshot({
      path: testInfo.outputPath('csv-touch.png'),
      fullPage: true
    })
    await testInfo.attach('csv-touch.json', {
      body: JSON.stringify(
        {
          browser: browser.version(),
          executable: browser.browserType().executablePath(),
          geometry,
          events
        },
        null,
        2
      ),
      contentType: 'application/json'
    })
  })
})
