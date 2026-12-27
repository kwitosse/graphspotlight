import { readFileSync } from 'node:fs'

import { expect, test } from '@playwright/test'
import {
  clipboardPermissions,
  readClipboard,
  recordClipboardWrites
} from './support/clipboard'

test.describe('documentation adoption journey', () => {
  test('the homepage leads to the development changelog and release notes', async ({
    page
  }) => {
    await page.goto('/')
    await page
      .getByRole('navigation', { name: 'Primary' })
      .getByRole('link', { name: 'Docs', exact: true })
      .click()
    await expect(page).toHaveURL('/docs/')
    await expect(
      page
        .locator('.docs-index')
        .getByRole('link', { name: 'Examples', exact: true })
    ).toBeVisible()
    await page
      .getByRole('link', { name: 'Read the development changelog' })
      .click()
    await expect(page).toHaveURL('/docs/development-history.html')
    await expect(
      page.locator('h1#graphspotlight-development-changelog')
    ).toHaveText('GraphSpotlight development changelog')
    for (const id of [
      'unreleased',
      'published-releases',
      'development-milestones',
      'history-coverage'
    ]) {
      await expect(page.locator(`h2#${id}`)).toBeVisible()
    }
    await page
      .locator('.vp-doc')
      .getByRole('link', { name: 'release notes', exact: true })
      .click()
    await expect(page).toHaveURL('/docs/changelog.html')
  })

  test('project status leads to the supported map PNG export workflow', async ({
    page
  }) => {
    await page.goto('/docs/project-status.html')
    const exportGuide = page.getByRole('link', {
      name: 'composite map export',
      exact: true
    })
    await expect(exportGuide).toBeVisible()
    await exportGuide.click()
    await expect(page).toHaveURL(
      /\/guides\/maplibre-overlay\.html#export-a-map-with-its-graph$/
    )
    await expect(
      page.getByRole('heading', { name: 'Export a map with its graph' })
    ).toBeVisible()
    const guide = page.locator('.vp-doc')
    await expect(
      guide.getByText('geo.exportComposite()', { exact: true })
    ).toBeVisible()
    await expect(
      guide.getByText('geo-export-unsupported', { exact: true })
    ).toBeVisible()
    await guide
      .getByRole('link', {
        name: 'geographic infrastructure example',
        exact: true
      })
      .click()
    await expect(
      page
        .locator('.vp-doc')
        .getByText('Export map image (PNG)', { exact: true })
    ).toBeVisible()
  })

  test('copies a runnable setup command from the guide', async ({
    page,
    context,
    browserName
  }) => {
    await context.grantPermissions(clipboardPermissions(browserName))
    await recordClipboardWrites(context)
    await page.goto('/docs/getting-started/')
    const block = page.locator('.vp-doc div.language-bash').first()
    const code = await block.locator('code').innerText()
    await block.hover()
    await block.locator('button.copy').click()
    await expect.poll(() => readClipboard(page, browserName)).toBe(code)
    expect(code).toContain('pnpm')
  })

  test('release provenance and example source come from the visited site', async ({
    page,
    request
  }) => {
    await page.goto('/docs/releases.html')
    const releases = page.locator('.vp-doc')
    const site = new URL('../', page.url())

    const revision = releases.getByRole('link', {
      name: 'revision.txt',
      exact: true
    })
    const revisionUrl = new URL('revision.txt', site)
    expect(
      new URL((await revision.getAttribute('href'))!, page.url()).href
    ).toBe(revisionUrl.href)
    await revision.click()
    await expect(page).toHaveURL(revisionUrl.href)
    await expect(page.locator('body')).toHaveText(
      /^\s*(?:[0-9a-f]{40}|local)\s*$/
    )

    await page.goto('/docs/releases.html')
    const manifestUrl = new URL('manifest.json', site)
    const manifestResponse = page.waitForResponse(
      (response) =>
        response.url() === manifestUrl.href &&
        response.request().isNavigationRequest()
    )
    await releases.getByRole('link', { name: 'example manifest' }).click()
    await expect(page).toHaveURL(manifestUrl.href)
    const response = await manifestResponse
    expect(response.status()).toBe(200)
    const manifest: {
      examples: Array<{ id: string; path: string; sourcePath: string }>
    } = await response.json()
    const example = manifest.examples.find(
      ({ id }) => id === 'vanilla-quick-start'
    )
    expect(example).toBeDefined()
    const sourceResponse = await request.get(
      new URL(`source/${example!.sourcePath}`, site).href
    )
    expect(sourceResponse.status()).toBe(200)
    expect(await sourceResponse.body()).toEqual(
      readFileSync(new URL(`../../${example!.sourcePath}`, import.meta.url))
    )
    await page.goto(
      new URL(`${example!.path.replace(/^examples\//, '')}/index.html`, site)
        .href
    )
    await expect(
      page.locator('canvas[data-graphora-renderer="canvas-2d"]')
    ).toBeVisible()

    await page.goto('/docs/releases.html')
    for (const name of [
      'project status',
      'API reference',
      'unreleased changelog',
      'contribution and support paths',
      'synthetic reproduction guide',
      'atomic-batch migration'
    ]) {
      const link = releases.getByRole('link', { name, exact: true }).first()
      const target = new URL((await link.getAttribute('href'))!, page.url())
      expect(target.origin).toBe(site.origin)
      expect((await request.get(target.href)).status()).toBe(200)
    }
  })

  test('explorer guide leads to an inspectable dependency', async ({
    page
  }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 1000 })
    await page.goto('/docs/guides/dependency-explorer.html')
    await page.locator('.vp-doc a[href*="/react/explorer"]').first().click()
    await expect(
      page.getByRole('heading', { name: 'Explore service dependencies' })
    ).toBeVisible()
    await page.getByLabel('Find a component', { exact: true }).fill('orders')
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
    await expect(page.getByLabel('Selection details')).toContainText(
      'Authorize a payment'
    )
    await expect(page.locator('canvas')).toBeVisible()
    await page.screenshot({
      path: testInfo.outputPath('dependency-explorer.png')
    })
  })

  test('opens rendered guides from the landing page and reaches a live example', async ({
    page
  }, testInfo) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto('/')
    await expect(page.locator('#hero-graph')).toHaveAttribute(
      'data-ready',
      'true'
    )
    await page.screenshot({
      path: testInfo.outputPath('landing-desktop.png')
    })
    await page.locator('a[href*="docs/getting-started/"]').first().click()
    await expect(page).toHaveURL(/\/docs\/getting-started\/(?:index.html)?$/)
    await expect(page.locator('.vp-doc h1')).toBeVisible()

    await page.locator('.vp-doc a[href*="vanilla"]').first().click()
    await expect(page).toHaveURL(/\/docs\/getting-started\/vanilla(?:\.html)?$/)
    await expect(page.locator('.vp-doc')).toContainText('createGraphEngine')
    await page.screenshot({ path: testInfo.outputPath('guide-desktop.png') })
    await expect(
      page.locator('.vp-doc .language-ts code').first()
    ).toBeVisible()

    await page.locator('.vp-doc a[href*="vanilla-payments"]').first().click()
    await expect(page).toHaveURL(/\/vanilla-payments\.html$/)
    await expect(
      page.frameLocator('.tutorial-preview iframe').locator('canvas')
    ).toBeVisible()
    expect(errors).toEqual([])
  })

  test('search finds troubleshooting content and opens the result', async ({
    page
  }) => {
    await page.goto('/docs/')
    await page
      .getByRole('button', { name: /search/i })
      .first()
      .click()
    const search = page.getByRole('searchbox')
    await expect(search).toBeVisible()
    await search.fill('troubleshooting')
    const result = page.locator('.VPLocalSearchBox a[href*="troubleshooting"]')
    await expect(result.first()).toBeVisible()
    await result.first().click()
    await expect(page).toHaveURL(/\/docs\/troubleshooting(?:\.html)?(?:#.*)?$/)
    await expect(page.locator('.vp-doc h1')).toBeVisible()
  })

  test('mobile catalog keeps a shared platform when jumping to a task', async ({
    page
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/docs/examples/#react')
    const cards = page.locator('.example-card')
    await expect(page.locator('#react')).toHaveAttribute('aria-current', 'true')
    await expect(cards.first()).toHaveAttribute('data-section', 'react')
    await expect(
      page.locator('.example-card:not([data-section="react"])')
    ).toHaveCount(0)

    await page.locator('.catalog-tasks summary').click()
    await page.locator('.catalog-jumps a[href="#react--layouts"]').click()
    await page.reload()
    await expect(page.locator('#react--layouts h2')).toBeInViewport()
    await page.locator('#react--layouts .example-section-heading a').click()
    await page.locator('#all').click()
    await expect(cards.first()).toHaveAttribute(
      'data-example-id',
      'vanilla-quick-start'
    )
    await expect(
      page.getByRole('link', { name: 'Take the six-step tour' })
    ).toHaveAttribute('href', '/vanilla/quick-start/index.html?tour=1')
  })

  test('example catalog connects a working demo with source and API reference', async ({
    page,
    request
  }) => {
    await page.goto('/docs/examples/')
    await expect(page.locator('.vp-doc h1')).toBeVisible()
    const source = page.locator('.vp-doc a[href*="/source/"]').first()
    const sourceHref = await source.getAttribute('href')
    expect(sourceHref).toBeTruthy()
    expect(sourceHref).toMatch(/\.html$/)
    const response = await request.get(new URL(sourceHref!, page.url()).href)
    expect(response.status()).toBe(200)
    expect(await response.text()).toMatch(/data-raw-source/)
    await page.locator('a[href*="/docs/api/reference/"]').first().click()
    await expect(page).toHaveURL(/\/docs\/api\/reference\/(?:index.html)?$/)
    await expect(page.locator('body')).toContainText('@graphspotlight/engine')
  })

  test('Graphology example connects the live workflow to its deployed source and API', async ({
    page,
    request
  }) => {
    await page.goto('/vanilla/data-roundtrip/index.html')
    await page
      .getByRole('button', { name: 'Change the Graphology data' })
      .click()
    await page.getByRole('button', { name: 'Load Graphology changes' }).click()
    await expect(page.locator('#graphology-status')).toContainText(
      'applied; committed: true'
    )
    await page.getByRole('link', { name: 'Read the guide' }).click()
    await page
      .getByRole('link', {
        name: 'how to pull an explicit Graphology snapshot'
      })
      .click()
    await expect(page).toHaveURL(
      /\/docs\/concepts\/data-reconciliation\.html#explicit-graphology-adoption$/
    )

    const live = page.getByRole('link', { name: 'live Graphology workflow' })
    const liveHref = await live.getAttribute('href')
    expect(liveHref).toBeTruthy()
    expect(new URL(liveHref!, page.url()).href).toBe(
      new URL('/vanilla/data-roundtrip/index.html#graphology-panel', page.url())
        .href
    )
    const source = page.getByRole('link', { name: 'Graphology example source' })
    const sourceHref = await source.getAttribute('href')
    expect(sourceHref).toMatch(/\.ts\.html$/)
    // The viewer page's raw file is the byte-identical source.
    const response = await request.get(
      new URL(sourceHref!.replace(/\.html$/, ''), page.url()).href
    )
    expect(response.status()).toBe(200)
    expect(await response.body()).toEqual(
      readFileSync(
        new URL(
          '../../examples/vanilla/data-roundtrip/src/graphology-demo.ts',
          import.meta.url
        )
      )
    )

    await page.getByRole('link', { name: 'Graphology adapter API' }).click()
    await expect(page).toHaveURL(
      /\/docs\/api\/reference\/modules\/_graphspotlight_adapter-graphology\.html$/
    )
    await page
      .getByRole('link', { name: 'createGraphologyPullBridge', exact: true })
      .click()
    await expect(page).toHaveURL(
      /\/docs\/api\/reference\/functions\/.*\.createGraphologyPullBridge\.html$/
    )
  })

  test('mobile docs navigation stays usable without page overflow', async ({
    page
  }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/docs/getting-started/react.html')
    await expect(page.locator('.vp-doc h1')).toBeVisible()
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1
      )
    ).toBe(true)
    const menu = page.getByRole('button', { name: 'Docs menu', exact: true })
    await expect(menu).toBeVisible()
    await menu.click()
    await expect(menu).toHaveAttribute('aria-expanded', 'true')
    const sidebar = page.locator('#VPSidebarNav')
    await sidebar
      .getByRole('button', { name: 'Troubleshooting and support' })
      .click()
    await sidebar
      .getByRole('link', { name: 'Troubleshooting', exact: true })
      .click()
    await expect(page.locator('.vp-doc h1')).toHaveText('Troubleshooting')
    await expect(menu).toHaveAttribute('aria-expanded', 'false')
    await expect(page.locator('.VPBackdrop')).toBeHidden()
    await page.screenshot({
      path: testInfo.outputPath('docs-mobile.png'),
      animations: 'disabled'
    })
  })
})

for (const kind of ['vanilla', 'react'] as const) {
  test(`${kind} tutorial uses runnable source and returns from preview to first change`, async ({
    page
  }) => {
    await page.goto('/docs/getting-started/')
    await page.locator(`.start-paths a[href="./${kind}.html"]`).click()
    const [file, extension] = kind === 'react' ? ['App', 'tsx'] : ['main', 'ts']
    const source = readFileSync(
      new URL(
        `../../examples/starters/${kind}/src/${file}.${extension}`,
        import.meta.url
      ),
      'utf8'
    )
    const code = page.locator(`.vp-doc .language-${extension} code`).first()
    expect((await code.innerText()).trim()).toBe(source.trim())
    // The guide loads its preview only when a reader gets near it.
    await page.locator('.tutorial-preview iframe').scrollIntoViewIfNeeded()
    const canvas = page
      .frameLocator('.tutorial-preview iframe')
      .locator('canvas')
    await expect(canvas).toBeVisible()
    // WebKit draws no frames for an iframe that is off screen.
    await canvas.scrollIntoViewIfNeeded()
    await expect
      .poll(() =>
        canvas.evaluate((element: HTMLCanvasElement) => {
          const pixels = element
            .getContext('2d')!
            .getImageData(0, 0, element.width, element.height).data
          let blue = 0
          for (let i = 0; i < pixels.length; i += 4) {
            if (
              pixels[i] === 52 &&
              pixels[i + 1] === 85 &&
              pixels[i + 2] === 239
            )
              blue++
          }
          return blue
        })
      )
      .toBeGreaterThan(100)
    await page.getByRole('link', { name: 'lesson 2', exact: true }).click()
    await expect(page.locator('.vp-doc')).toContainText(
      'Map your own domain records'
    )
    await page
      .locator('.vp-doc')
      .getByRole('link', { name: 'Load your own data', exact: true })
      .click()
    await expect(page.locator('.vp-doc h1')).toHaveText('Load your own data')
    await page
      .locator('.vp-doc')
      .getByRole('link', { name: 'Open the data roundtrip demo' })
      .click()
    await expect(page.locator('#status')).toContainText('Reloaded 3 nodes')
    await page
      .getByRole('link', { name: 'Read the guide', exact: true })
      .click()
    await expect(page.locator('.vp-doc h1')).toHaveText('Load your own data')
  })
}

for (const width of [320, 390]) {
  test(`touch documentation at ${width}px copies code and contains wide content`, async ({
    browser,
    browserName
  }, testInfo) => {
    const context = await browser.newContext({
      viewport: { width, height: 844 },
      hasTouch: true,
      isMobile: browserName !== 'firefox',
      permissions: clipboardPermissions(browserName)
    })
    await recordClipboardWrites(context)
    const page = await context.newPage()
    try {
      for (const route of [
        'getting-started/',
        'getting-started/vanilla.html',
        'getting-started/react.html',
        'guides/layouts.html',
        'project-status.html'
      ]) {
        await page.goto(
          new URL(`/docs/${route}`, testInfo.project.use.baseURL).href
        )
        await expect(page.locator('.vp-doc h1')).toBeVisible()
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1
          )
        ).toBe(true)
      }
      await page.goto(
        new URL(
          '/docs/getting-started/react.html',
          testInfo.project.use.baseURL
        ).href
      )
      const copy = page.locator('.vp-doc .language-tsx button.copy').first()
      await copy.scrollIntoViewIfNeeded()
      await expect(copy).toHaveCSS('opacity', '1')
      // The button is always visible on touch screens, so it must not cover code.
      const button = (await copy.boundingBox())!
      const firstLine = (await copy
        .locator('xpath=..')
        .locator('code .line')
        .first()
        .boundingBox())!
      expect(firstLine.y).toBeGreaterThanOrEqual(button.y + button.height)
      await copy.tap()
      await expect
        .poll(() => readClipboard(page, browserName))
        .toContain('createRoot')
      await page.locator('h1').first().scrollIntoViewIfNeeded()
      await page.screenshot({
        path: testInfo.outputPath(`first-graph-${width}.png`)
      })
    } finally {
      await context.close()
    }
  })
}
