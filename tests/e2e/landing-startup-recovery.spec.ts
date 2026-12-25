import { readFileSync, writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

const starterSource = readFileSync(
  new URL('../../examples/starters/react/src/main.tsx', import.meta.url),
  'utf8'
)

const catalogCount = (
  JSON.parse(
    readFileSync(
      new URL('../../examples/manifest.json', import.meta.url),
      'utf8'
    )
  ) as { examples: unknown[] }
).examples.length

const heroModule = /\/gallery\/assets\/hero-[^/]+\.js$/
const renderedCatalogScript =
  /<script id="gallery-catalog-controller">[\s\S]*?<\/script>/

for (const width of [320, 390, 1280, 1440]) {
  test(`delayed module keeps usable navigation and recipe at ${width}px`, async ({
    page
  }) => {
    test.skip(
      test.info().project.name !== 'chromium',
      'Needs the Chromium DevTools protocol.'
    )
    await page.setViewportSize({ width, height: 900 })
    let release!: () => void
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route('**/gallery/assets/*.js', async (route) => {
      await held
      await route.continue().catch(() => {
        // Navigating away can cancel this intentionally held document request.
      })
    })
    try {
      await page.goto('/', { waitUntil: 'commit' })
      const fallback = page.locator('#hero-fallback')
      await expect(fallback).toBeVisible()
      await expect(fallback).toContainText('takes a while')
      await expect(page.locator('#hero-title')).toBeVisible()
      const action = fallback.getByRole('link', {
        name: 'Open the service map app',
        exact: true
      })
      await expect(action).toBeVisible()
      const recipe = page.locator('.landing-recipe code')
      await expect(recipe).toContainText('<Graph')
      expect(starterSource).toContain((await recipe.textContent())!.trim())
      let capturedHeight = 900
      // Long lines scroll inside the code block.
      const block = page.locator('.landing-recipe')
      for (const target of [fallback, action, block]) {
        const bounds = await target.boundingBox()
        expect(bounds!.x).toBeGreaterThanOrEqual(0)
        expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width)
        capturedHeight = Math.max(capturedHeight, bounds!.y + bounds!.height)
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth
        )
      ).toBe(true)
      // A held module keeps document.fonts.ready pending. Capture the actual
      // native landing and recipe without waiting for the held script.
      const capture = await page.context().newCDPSession(page)
      try {
        const { cssContentSize } = await capture.send('Page.getLayoutMetrics')
        const { data } = await capture.send('Page.captureScreenshot', {
          captureBeyondViewport: true,
          clip: { ...cssContentSize, height: capturedHeight, scale: 1 }
        })
        writeFileSync(
          test.info().outputPath(`static-start-${width}.png`),
          Buffer.from(data, 'base64')
        )
      } finally {
        await capture.detach()
      }
      await action.click()
      await expect(page).toHaveURL(/\/react\/service-map\/index.html$/)
      await expect(page.locator('h1')).toBeVisible()
    } finally {
      release()
    }
  })
}

test('an unavailable entrance leaves the catalog and static sample guide usable', async ({
  page
}) => {
  await page.route('**/gallery/assets/*.js', (route) => route.abort('failed'))
  await page.goto('/gallery/')
  await expect(page.locator('#example-count')).toHaveText(String(catalogCount))
  await expect(page.locator('#example-search')).toBeEnabled()
  await expect(page.locator('#examples-list [data-example-id]')).toHaveCount(
    catalogCount
  )
  await page
    .getByRole('searchbox', { name: 'Search examples' })
    .fill('Mount the engine without a framework')
  await expect(page.locator('#examples-result-count')).toHaveText('1 example')
  await expect(
    page
      .locator('[data-example-id="vanilla-basic"]')
      .getByRole('link', { name: /^Open example:/ })
  ).toBeVisible()
  await page.goto('/')
  await expect(page.locator('#hero-fallback')).toBeVisible()
  await page
    .locator('#hero-fallback')
    .getByRole('link', { name: 'Read the getting started guide' })
    .click()
  await expect(page).toHaveURL(/\/docs\/getting-started\/$/)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
})

test('the gallery catalog works before its module and never requests the hero', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  let release!: () => void
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/gallery/assets/index-*.js', async (route) => {
    await held
    await route.continue()
  })
  const heroRequests: string[] = []
  page.on('request', (request) => {
    if (heroModule.test(request.url())) heroRequests.push(request.url())
  })
  try {
    await page.goto('/gallery/#examples', { waitUntil: 'commit' })
    await expect(page.locator('#examples-list [data-example-id]')).toHaveCount(
      catalogCount
    )
    await expect(page.locator('#example-search')).toBeEnabled()
    await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'smooth')
    expect(heroRequests).toEqual([])
  } finally {
    release()
  }
  const search = page.getByRole('searchbox', { name: 'Search examples' })
  await expect(page.locator('#examples-title')).toBeInViewport()
  await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'smooth')
  await page.getByRole('link', { name: 'Search all examples' }).click()
  await expect(search).toBeInViewport()
  await search.fill('Mount the engine without a framework')
  await expect(page.locator('#examples-result-count')).toHaveText('1 example')
  await expect(
    page.locator('[data-example-id="vanilla-basic"]')
  ).toBeInViewport()
  await expect(page.locator('#hero-graph')).toHaveCount(0)
  expect(heroRequests).toEqual([])
})

for (const { width, height, prefiltered } of [
  { width: 390, height: 844, prefiltered: false },
  { width: 390, height: 844, prefiltered: true },
  { width: 1440, height: 900, prefiltered: true }
]) {
  test(`the ${prefiltered ? 'prefiltered' : 'default'} reduced-motion catalog is ready before the held module at ${width}px`, async ({
    page
  }) => {
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const heroRequests: string[] = []
    page.on('request', (request) => {
      if (heroModule.test(request.url())) heroRequests.push(request.url())
    })
    let release!: () => void
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    let entryRequests = 0
    await page.route('**/gallery/assets/index-*.js', async (route) => {
      entryRequests += 1
      await held
      await route.continue()
    })
    const catalog = page.locator('#examples')
    const search = page.getByRole('searchbox', { name: 'Search examples' })
    const row = catalog.locator('[data-example-id="vanilla-basic"]')
    const documentTop = () =>
      catalog.evaluate((node) => node.getBoundingClientRect().top + scrollY)
    const query = prefiltered ? 'Mount the engine without a framework' : ''
    const suffix = prefiltered
      ? '?q=Mount+the+engine+without+a+framework#examples'
      : '#examples'
    const expectedCount = prefiltered ? 1 : catalogCount
    let before: number
    let originalRow
    try {
      await page.goto(`/gallery/${suffix}`, { waitUntil: 'commit' })
      await expect(search).toBeEnabled()
      await expect(search).toHaveValue(query)
      await expect(catalog.locator('[data-example-id]')).toHaveCount(
        expectedCount
      )
      await expect(row.locator('.example-preview')).toHaveCSS(
        'aspect-ratio',
        '16 / 9'
      )
      await expect(
        row.getByRole('link', { name: /^Open example:/ })
      ).toBeVisible()
      if (prefiltered) {
        await expect(page.locator('#featured-examples')).toBeHidden()
        await expect(page.locator('#apps')).toBeHidden()
        await expect(page.locator('#examples-result-count')).toHaveText(
          '1 example'
        )
      }
      await expect.poll(() => entryRequests).toBe(1)
      expect(heroRequests).toEqual([])
      before = await documentTop()
      originalRow = await row.evaluateHandle((node) => node)
    } finally {
      release()
    }

    await expect(page.locator('#examples-title')).toBeInViewport()
    await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'auto')
    await expect(search).toHaveValue(query)
    expect(Math.abs((await documentTop()) - before)).toBeLessThan(1)
    expect(
      await row.evaluate((node, original) => node === original, originalRow)
    ).toBe(true)
    await originalRow.dispose()
    expect(heroRequests).toEqual([])
  })
}

test('an absent inline catalog script keeps all static destinations usable', async ({
  page
}) => {
  await page.route(
    (url) => url.pathname === '/gallery/',
    async (route) => {
      const response = await route.fetch()
      const html = await response.text()
      expect(html).toMatch(renderedCatalogScript)
      const headers = { ...response.headers() }
      delete headers['content-length']
      delete headers['content-encoding']
      delete headers.etag
      await route.fulfill({
        response,
        headers,
        body: html.replace(renderedCatalogScript, '')
      })
    }
  )
  await page.goto('/gallery/')
  await expect(page.locator('#example-search')).toBeDisabled()
  await expect(page.locator('#examples-list [data-example-id]')).toHaveCount(
    catalogCount
  )
  await expect(page.locator('#examples-list [data-example-id] a')).toHaveCount(
    catalogCount * 3
  )
  await page
    .locator('[data-example-id="vanilla-basic"]')
    .getByRole('link', {
      name: 'Read guide: Mount the engine without a framework'
    })
    .click()
  await expect(page).toHaveURL(/\/docs\/getting-started\/vanilla\.html$/)
})

test('an unavailable hero module leaves the appearance controls usable', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route(heroModule, (route) => route.abort('failed'))
  await page.goto('/')

  await expect(page.locator('#hero-calls')).toHaveText(
    'The sample is not available.'
  )
  await expect(page.locator('#hero-service')).toBeDisabled()
  await expect(page.locator('#hero-tour')).toBeHidden()
  await expect(page.locator('#hero-fallback')).toContainText('could not start')
  await expect(page.locator('#hero-graph canvas')).toHaveCount(0)
  await page.getByLabel('Appearance', { exact: true }).selectOption('dark')
  await expect(page.locator('html')).toHaveAttribute(
    'data-graphora-theme',
    'dark'
  )
  expect(errors).toEqual([])
})

test('a real partially mounted Canvas failure is caught and releases its canvas', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 900 })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    const descriptor = Object.getOwnPropertyDescriptor(
      HTMLCanvasElement.prototype,
      'width'
    )!
    Object.defineProperty(HTMLCanvasElement.prototype, 'width', {
      ...descriptor,
      set(value: number) {
        if (this.isConnected && this.parentElement?.id === 'hero-graph') {
          Object.defineProperty(
            HTMLCanvasElement.prototype,
            'width',
            descriptor
          )
          document.documentElement.dataset.partialHeroCanvas = 'observed'
          throw new Error('Canvas allocation unavailable')
        }
        descriptor.set!.call(this, value)
      }
    })
  })
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute(
    'data-partial-hero-canvas',
    'observed'
  )
  await expect(page.locator('#hero-calls')).toHaveText(
    'The sample is not available.'
  )
  await expect(page.locator('#hero-service')).toBeDisabled()
  await expect(page.locator('#hero-tour')).toBeHidden()
  await expect(page.locator('#hero-fallback')).toContainText('could not start')
  await expect(page.locator('#hero-graph canvas')).toHaveCount(0)
  await page.getByLabel('Appearance', { exact: true }).selectOption('dark')
  await expect(page.locator('html')).toHaveAttribute(
    'data-graphora-theme',
    'dark'
  )
  await expect(page.locator('#hero-graph canvas')).toHaveCount(0)
  await page.screenshot({
    path: test.info().outputPath('canvas-startup-failure.png'),
    fullPage: true
  })
  await page
    .locator('#hero-fallback')
    .getByRole('link', { name: 'Open the service map app', exact: true })
    .click()
  await expect(page).toHaveURL(/\/react\/service-map\/index.html$/)
  await expect(page.locator('h1')).toBeVisible()
  expect(errors).toEqual([])
})

test('the recipe section leads to a guide with a live, editable three-service example', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#hero-graph')).toHaveAttribute(
    'data-ready',
    'true'
  )
  await expect(page.locator('#hero-fallback')).toBeHidden()
  await expect(
    page.getByRole('link', { name: 'Try it in StackBlitz' })
  ).toHaveAttribute('href', /stackblitz\.com.*examples\/starters\/react$/)
  await page.getByRole('link', { name: 'Follow the React quickstart' }).click()
  await expect(page).toHaveURL(/\/docs\/getting-started\/react\.html$/)
  await page.locator('.tutorial-preview iframe').scrollIntoViewIfNeeded()
  await expect(
    page.locator('.tutorial-preview iframe').contentFrame().locator('canvas')
  ).toHaveCount(1)
  await page.goto('/vanilla/first-graph/index.html')
  await expect(page.locator('#graph canvas')).toBeVisible()
  await expect(page.locator('#status')).toContainText('3')
  await page.locator('#records').fill(
    JSON.stringify({
      services: [{ key: 'one', name: 'One service' }],
      dependencies: []
    })
  )
  await page.getByRole('button', { name: 'Load records', exact: true }).click()
  await expect(page.locator('#status')).toContainText('1')
})
