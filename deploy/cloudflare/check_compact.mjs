import { chromium, webkit, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { log } from 'node:console'

async function checkStarter(page, name) {
  await page.goto('/')
  await page.getByRole('link', { name: 'Build your first graph' }).click()
  await page
    .locator('main')
    .getByRole('link', { name: 'installation guide', exact: true })
    .click()
  await expect(
    page.getByRole('heading', { name: 'Run the starter in a new project' })
  ).toBeVisible()
  await page.locator('main').getByRole('link', { name, exact: true }).click()
  // Vanilla comes first. Only the React command installs the React package.
  const command = page
    .locator('main pre code')
    .filter({ hasText: 'npm install --save-exact' })
    .nth(name === 'React' ? 1 : 0)
  await expect(command).toBeVisible()
  await command.evaluate((el) => el.ownerDocument.fonts.ready)
  const packages =
    name === 'React'
      ? ['react', 'layouts']
      : ['core', 'engine', 'interactions', 'layouts', 'renderer']
  const expected = [
    'npm install --save-exact',
    ...packages.map((pkg) => `@graphspotlight/${pkg}`)
  ].join(' ')
  assert.equal(await command.innerText(), expected)
  const { scrollWidth, clientWidth } = await page
    .locator('html')
    .evaluate((root) => ({
      scrollWidth: root.scrollWidth,
      clientWidth: root.clientWidth
    }))
  assert.equal(clientWidth, page.viewportSize().width)
  assert.ok(
    scrollWidth <= clientWidth,
    `${name}: page width ${scrollWidth} > ${clientWidth}`
  )

  // Native copy/paste checks soft wraps without requesting clipboard permissions.
  await command.selectText()
  assert.ok(
    await command.evaluate((el) => el.ownerDocument.execCommand('copy'))
  )
  const paste = await page
    .locator('body')
    .evaluateHandle((body) =>
      body.appendChild(body.ownerDocument.createElement('textarea'))
    )
  await paste.focus()
  await page.keyboard.press('ControlOrMeta+v')
  assert.equal(await paste.inputValue(), expected)
  await paste.evaluate((el) => el.remove())

  await page
    .getByRole('link', { name: name + ' starter guide', exact: true })
    .click()
  await expect(page.locator('main h1')).toContainText(
    `Your first ${name === 'React' ? 'React' : 'TypeScript'} graph`
  )
  await page
    .getByRole('link', { name: 'Open the standalone preview', exact: true })
    .click()
  await page.getByRole('button', { name: 'Inspect Gateway → Orders' }).click()
  await expect(page.locator('#clicked')).toContainText('Gateway → Orders')
  await page.getByRole('button', { name: 'Add Payments' }).click()
  await expect(page.locator('#updated-text')).toContainText('Payments added.')
}

async function checkPlayground(page) {
  await page.goto('/playground/')
  await expect(page.locator('main canvas').first()).toBeVisible()
  await expect(page.getByText('14 nodes, 15 edges')).toBeVisible()
}

async function checkBlog(page) {
  await page.goto('/blog/')
  await expect(page.locator('main h1')).toHaveText('Blog')
  await page
    .getByRole('link', { name: /How to add nodes/ })
    .first()
    .click()
  await expect(page.locator('main h1')).toContainText('How to add nodes')
  await page.goto('/blog/demos/stable-update/')
  await expect(page.locator('canvas').first()).toBeVisible()
}

const baseURL = 'http://127.0.0.1:8787'
for (const [type, width] of [
  [chromium, 1280],
  [chromium, 320],
  [chromium, 390],
  [webkit, 1280],
  [webkit, 320],
  [webkit, 390]
]) {
  const desktop = width === 1280
  const browser = await type.launch(
    type === chromium ? { args: ['--enable-unsafe-swiftshader'] } : {}
  )
  try {
    const page = await browser.newPage({
      baseURL,
      viewport: { width, height: 844 },
      isMobile: !desktop,
      hasTouch: !desktop
    })
    page.setDefaultTimeout(12000)
    const errors = []
    let worker = false
    page.on('pageerror', (error) => errors.push(error.message.slice(0, 140)))
    page.on('response', (r) => {
      if (
        r.url().includes('/maplibre-gl-worker-') &&
        r.status() === 200 &&
        r.headers()['content-type'].includes('javascript')
      )
        worker = true
      if (r.status() >= 400 && r.url().startsWith(baseURL))
        errors.push(r.status() + ' ' + r.url())
    })
    // Use a local style so the real MapLibre worker can paint without external requests.
    await page.route('**/*', (route) => {
      const url = route.request().url()
      if (url.startsWith(baseURL + '/')) return route.continue()
      if (url === 'https://tiles.openfreemap.org/styles/positron')
        return route.fulfill({
          headers: { 'Access-Control-Allow-Origin': '*' },
          json: {
            version: 8,
            sources: {
              point: {
                type: 'geojson',
                data: {
                  type: 'Feature',
                  properties: {},
                  geometry: { type: 'Point', coordinates: [13.405, 52.52] }
                }
              }
            },
            layers: [
              {
                id: 'surface',
                type: 'background',
                paint: { 'background-color': '#edf1ea' }
              },
              { id: 'point', type: 'circle', source: 'point' }
            ]
          }
        })
      return route.abort()
    })
    await page.goto('/')
    await expect(page.locator('#hero-graph')).toHaveAttribute(
      'data-ready',
      'true'
    )
    const cards = page.locator('[data-showcase]')
    await expect(cards).toHaveCount(5)
    await expect(
      page.locator('#examples-list, #gallery-catalog-controller')
    ).toHaveCount(0)
    await page.locator('#hero-service').selectOption('orders')
    await expect(page.locator('#hero-name')).toHaveText('Orders')
    assert.ok(
      (await page.locator('html').evaluate((el) => el.scrollWidth)) <= width
    )
    await expect(page.locator('.home-posts article')).toHaveCount(3)
    await page.goto('/gallery/')
    await expect(cards).toHaveCount(11)
    await page.goto('/')
    await page.getByRole('link', { name: 'MIT license · npm alpha' }).click()
    await expect(page.locator('main h1')).toHaveText(/Project status/)
    const alpha = (await page.locator('main').textContent()).includes(
      'GraphSpotlight is in public alpha.'
    )
    if (alpha) {
      await expect(page.locator('main')).toContainText('0.1.0-alpha.11')
      await checkStarter(page, 'Vanilla')
      await checkStarter(page, 'React')
    } else {
      await expect(page.locator('main')).toContainText(
        /not yet (?:published|available) on npm/
      )
    }
    await checkPlayground(page)
    await checkBlog(page)
    await page.goto('/docs/')
    await page
      .locator('main')
      .getByRole('link', { name: 'How it works' })
      .first()
      .click()
    await expect(page.locator('.graph-flow li')).toHaveCount(5)
    for (const route of ['/', '/docs/']) {
      for (const name of ['yFiles for HTML', 'Ogma.js']) {
        await page.goto(route)
        await page
          .locator('.compare-links')
          .getByRole('link', {
            name: 'GraphSpotlight vs. ' + name,
            exact: true
          })
          .click()
        await expect(page.locator('main h1')).toContainText(name)
        await expect(page.locator('main')).toContainText(
          alpha
            ? 'is available from npm.'
            : 'The complete SDK is not yet available on npm.'
        )
        const image = page.locator('main .comparison-proof img:visible')
        await expect(image).toHaveCount(1)
        await expect
          .poll(() => image.evaluate((element) => element.naturalWidth))
          .toBeGreaterThan(0)
        if (name === 'Ogma.js')
          await expect(
            page.locator('main .comparison-proof figcaption')
          ).toContainText('Traced service call')
      }
    }
    // The stylesheet that hides local source downloads must keep these links.
    for (const [route, count] of [
      ['/docs/compare/benchmarks.html', 5],
      ['/docs/contributing.html', 7]
    ]) {
      await page.goto(route)
      const links = page.locator('main a[href^="https://github.com/"]')
      await expect(links).toHaveCount(count)
      for (const link of await links.all()) await expect(link).toBeVisible()
    }
    await page.goto('/gallery/')
    await cards
      .getByRole('link', {
        name: 'Close a road and find the next route',
        exact: true
      })
      .click()
    await expect(page.getByTestId('minutes')).toHaveText('2 min')
    await page.getByRole('radio', { name: /Disable S → A/ }).check()
    await expect(page.getByTestId('minutes')).toHaveText('5 min')
    await page.getByRole('button', { name: 'Reset scenario' }).click()
    await expect(page.getByTestId('route')).toHaveText('S → A → T')
    await page.goto('/gallery/')
    await cards
      .getByRole('link', {
        name: 'Trace a request from shop to payment',
        exact: true
      })
      .click()
    await page.getByLabel('Find a component').fill('Orders')
    await page.getByRole('button', { name: /^Orders/ }).click()
    await page.getByRole('button', { name: 'Trace Orders → Payments' }).click()
    await expect(page.locator('.path-endpoints li')).toHaveText([
      'Orders',
      'Payments'
    ])
    if (desktop && type === chromium) {
      await page.goto('/geo-maplibre/vanilla/index.html')
      await expect(page.locator('#status')).toContainText('Map ready', {
        timeout: 25000
      })
      assert.ok(worker)
      await expect(page.locator('.maplibregl-canvas')).toBeVisible()
      const drawn = async () =>
        page
          .locator('#scene canvas[data-graphora-renderer="canvas-2d"]')
          .evaluate((c) => {
            const d = c
              .getContext('2d')
              .getImageData(0, 0, c.width, c.height).data
            return d.some((v, i) => i % 4 === 3 && v > 0)
          })
      await expect.poll(drawn).toBe(true)
      await page.locator('#search').fill('Berlin gateway')
      await page.locator('#results button').first().click()
      await expect(page.locator('#detail-content')).toContainText(
        'original ID 0'
      )
      await page.locator('#mode').click()
      await expect(page.locator('#scene-title')).toHaveText(
        'Same source topology'
      )
      await expect(page.locator('#selection')).toContainText('[0]')
      await expect(
        page.locator('#scene canvas[data-graphora-renderer="canvas-2d"]')
      ).toBeVisible()
      await expect.poll(drawn).toBe(true)
    }
    assert.deepEqual(errors, [])
    log(type.name(), width, 'passed')
  } finally {
    await browser.close()
  }
}
