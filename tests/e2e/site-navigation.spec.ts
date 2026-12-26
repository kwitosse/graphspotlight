import { readFileSync } from 'node:fs'
import { platform } from 'node:os'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { openFreeMapStyle } from '../../examples/geo-maplibre/tests/openfreemap-stub.js'
import { scrollSettled } from './support/paint.js'

const manifest = JSON.parse(
  readFileSync(new URL('../../examples/manifest.json', import.meta.url), 'utf8')
) as { examples: { id: string; previewPath: string; guidePath?: string }[] }

const mapWorkerPath = /\/geo-maplibre\/assets\/maplibre-gl-worker-[^/]+\.js$/

function canvasHasPaint(canvas: Locator) {
  return canvas.evaluate((element: HTMLCanvasElement) => {
    const context = element.getContext('2d')
    if (!context || !element.width || !element.height) return false
    const pixels = context.getImageData(
      0,
      0,
      element.width,
      element.height
    ).data
    for (let i = 4; i < pixels.length; i += 4) {
      if (
        pixels[i] !== pixels[0] ||
        pixels[i + 1] !== pixels[1] ||
        pixels[i + 2] !== pixels[2] ||
        pixels[i + 3] !== pixels[3]
      )
        return true
    }
    return false
  })
}

test.describe('complete site navigation', () => {
  for (const width of [320, 390, 1363]) {
    test(`compact home and guides share working entry points at ${width}px`, async ({
      page
    }) => {
      await page.setViewportSize({ width, height: 844 })
      await page.goto('/')
      await expect(page).toHaveURL('/')
      await expect(page.locator('.hero .eyebrow')).toHaveText(
        'MIT license · npm alpha'
      )
      await expect(page.locator('#hero-graph')).toHaveAttribute(
        'data-ready',
        'true'
      )
      await expect(page.locator('.showcase [data-showcase] h3 a')).toHaveCount(
        5
      )
      const menu = page.getByRole('button', { name: 'Menu', exact: true })
      const primary = page.getByRole('navigation', { name: 'Primary' })
      const links = [
        'Home',
        'Docs',
        'Examples',
        'Playground',
        'API',
        'Storybook',
        'Blog',
        'GitHub'
      ]
      if (width <= 1160) {
        await expect(primary).toBeHidden()
        await menu.press('Enter')
        await expect(menu).toHaveAttribute('aria-expanded', 'true')
        await expect(primary.getByRole('link')).toHaveText(links)
        await expect(
          primary.getByRole('link', { name: 'Blog' })
        ).toBeInViewport({ ratio: 1 })
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth
          )
        ).toBe(true)
        await page.keyboard.press('Escape')
        await expect(primary).toBeHidden()
        await expect(menu).toBeFocused()
        await menu.click()
        await page.locator('#hero-title').click()
        await expect(menu).toHaveAttribute('aria-expanded', 'false')
      } else {
        await expect(menu).toBeHidden()
        await expect(primary.getByRole('link')).toHaveText(links)
      }
      await expect(
        page.locator('#site-menu a[aria-current="page"]')
      ).toHaveText('Home')
      await expect(
        page.locator('#examples-list, #gallery-catalog-controller')
      ).toHaveCount(0)
      // A new visit starts the keyboard at the top of the page.
      await page.reload()
      await page.keyboard.press('Tab')
      await page.keyboard.press('Enter')
      await expect(page.locator('#hero-title')).toBeFocused()
      // The skip link scrolls smoothly, and a click on a moving page can miss.
      await scrollSettled(page)
      await page
        .getByRole('link', { name: 'Browse examples', exact: true })
        .click()
      await expect(page).toHaveURL('/gallery/#examples')
      await expect(page.locator('#example-search')).toBeVisible()
    })

    test(`the docs start page and a guide lead to each other at ${width}px`, async ({
      page
    }) => {
      await page.setViewportSize({ width, height: 844 })
      await page.goto('/docs/concepts/how-it-works.html')
      await expect(page.locator('.graph-flow li')).toHaveCount(5)
      const sidebar = page.locator('#VPSidebarNav')
      if (width < 960)
        await page
          .getByRole('button', { name: 'Docs menu', exact: true })
          .click()
      await expect(sidebar.locator('[aria-current="page"]')).toHaveText(
        'How it works'
      )
      if (width < 960) await page.keyboard.press('Escape')
      await page
        .getByRole('navigation', { name: 'Breadcrumb' })
        .getByRole('link', { name: 'Docs', exact: true })
        .click()
      await expect(page).toHaveURL('/docs/')
      await expect(
        page.locator('.starter-preview').getByRole('img')
      ).toBeVisible()
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth)
      ).toBeLessThanOrEqual(width)
      await page
        .locator('.docs-hero')
        .getByRole('link', { name: 'How it works' })
        .click()
      await expect(page).toHaveURL('/docs/concepts/how-it-works.html')
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth)
      ).toBeLessThanOrEqual(width)
    })
  }

  test('Home, docs and comparisons show the public npm alpha', async ({
    page
  }) => {
    for (const route of ['/', '/docs/']) {
      await page.goto(route)
      for (const [name, slug] of [
        ['yFiles for HTML', 'yfiles'],
        ['Ogma.js', 'ogma']
      ]) {
        await page
          .locator('.compare-links')
          .getByRole('link', { name: 'GraphSpotlight vs. ' + name })
          .click()
        await expect(page).toHaveURL('/docs/compare/' + slug + '.html')
        await expect(page.locator('h1')).toContainText(name)
        await expect(page.locator('main')).toContainText(
          'GraphSpotlight 0.1.0-alpha.5 is available from npm.'
        )
        await page.goBack()
        // Firefox aborts the next navigation while this one is still going on.
        await expect(page).toHaveURL(route)
        await expect(page.locator('.compare-links')).toBeVisible()
      }
    }
    await page.goto('/')
    await page.getByRole('link', { name: 'Get started', exact: true }).click()
    await expect(page.locator('main')).toContainText(
      'All 23 SDK packages are available on npm as 0.1.0-alpha.5.'
    )
    await page.goto('/')
    await page.getByRole('link', { name: 'Build your first graph' }).click()
    await page
      .locator('main')
      .getByRole('link', { name: 'installation guide' })
      .click()
    await expect(
      page.getByRole('heading', { name: 'Run the starter in a new project' })
    ).toBeVisible()
    for (const name of ['Vanilla', 'React']) {
      await page
        .locator('main')
        .getByRole('link', { name, exact: true })
        .click()
      await expect(page.locator('main h3#' + name.toLowerCase())).toBeVisible()
      await expect(
        page.getByRole('link', { name: name + ' starter guide', exact: true })
      ).toBeVisible()
    }
    await page.goto('/')
    await page.locator('.hero .eyebrow').click()
    await expect(page.locator('main')).toContainText(
      'GraphSpotlight is in public alpha.'
    )
  })

  test('the depot app reroutes and resets using its visible controls', async ({
    page
  }) => {
    await page.goto('/')
    await page.getByRole('link', { name: 'All demos and examples' }).click()
    await expect(page).toHaveURL('/gallery/')
    await page
      .getByRole('link', { name: 'Close a road and find the next route' })
      .click()
    await expect(page.getByTestId('route')).toHaveText('S → A → T')
    await expect(page.getByTestId('minutes')).toHaveText('2 min')
    await page.getByRole('radio', { name: /Disable S → A/ }).check()
    await expect(page.getByTestId('route')).toHaveText('S → B → T')
    await expect(page.getByTestId('minutes')).toHaveText('5 min')
    await page.getByRole('button', { name: 'Reset scenario' }).click()
    await expect(page.getByTestId('route')).toHaveText('S → A → T')
    await expect(page.getByTestId('minutes')).toHaveText('2 min')
  })

  test('root opens the overview and API documentation is navigable', async ({
    page
  }) => {
    await page.goto('/')
    await expect(page).toHaveURL('/')
    await page.getByRole('link', { name: 'API', exact: true }).click()
    await expect(page).toHaveURL(/\/docs\/api\/reference\/index.html$/)
    await expect(page.locator('body')).toContainText('@graphspotlight/engine')
  })

  test('keeps the words of the hero heading whole beside the rendered graph', async ({
    page
  }) => {
    for (const width of [320, 390, 768, 981, 1280, 1440]) {
      await page.setViewportSize({ width, height: 1000 })
      await page.goto('/')
      await expect(
        page.locator('#hero-graph[data-ready="true"] canvas')
      ).toBeVisible()
      const words = await page
        .getByRole('heading', { level: 1 })
        .evaluate(async (heading) => {
          await document.fonts.ready
          const outer = heading.getBoundingClientRect()
          // The last word has a color of its own.
          const texts = [
            heading.firstChild!,
            heading.lastElementChild!.firstChild!
          ]
          const found = texts.flatMap((text) =>
            [...text.textContent!.matchAll(/\S+/g)].map((match) => ({
              text,
              match
            }))
          )
          return found.map(({ text, match }) => {
            const range = document.createRange()
            range.setStart(text, match.index)
            range.setEnd(text, match.index + match[0].length)
            const bounds = range.getBoundingClientRect()
            return {
              word: match[0],
              lines: range.getClientRects().length,
              overflow: Math.max(
                outer.left - bounds.left,
                bounds.right - outer.right
              )
            }
          })
        })
      expect(words.at(-1)!.word).toBe('explore.')
      for (const { word, lines, overflow } of words) {
        expect(lines, `${word} at ${width}px`).toBe(1)
        expect(overflow, `${word} overflow at ${width}px`).toBeLessThanOrEqual(
          0.5
        )
      }
    }
  })

  for (const example of manifest.examples) {
    test(`gallery opens ${example.id}`, async ({ page, browserName }) => {
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      const usesBasemap = example.id.endsWith('-geographic-infrastructure')
      // Verify the existing offline fallback without depending on a third-party service.
      if (usesBasemap)
        await page.route(openFreeMapStyle, (route) => route.abort())
      await page.goto('/gallery/')
      const openExample = page
        .locator(`[data-example-id="${example.id}"]`)
        .getByRole('link', { name: /^Open example:/ })
      // Playwright does not report worker scripts in Firefox.
      if (usesBasemap && browserName !== 'firefox') {
        const [worker] = await Promise.all([
          page.waitForResponse((response) =>
            mapWorkerPath.test(new URL(response.url()).pathname)
          ),
          openExample.click()
        ])
        expect(worker.ok()).toBe(true)
        expect(worker.headers()['content-type']).toMatch(/javascript/i)
      } else {
        await openExample.click()
      }
      await expect(page).toHaveURL(
        new RegExp(example.previewPath.slice(2).replaceAll('.', '\\.'))
      )
      if (usesBasemap) {
        await expect(page.locator('#basemap-status')).toContainText(
          'Showing the local reference grid'
        )
        await expect(
          page.getByRole('button', { name: 'Fit locations' })
        ).toBeEnabled()
      }
      const canvases = page.locator(
        'canvas[data-graphora-renderer="canvas-2d"]'
      )
      await expect(canvases.first()).toBeVisible()
      for (const canvas of await canvases.all()) {
        await expect(canvas).toBeVisible()
        await expect.poll(() => canvasHasPaint(canvas)).toBe(true)
      }
      if (usesBasemap) {
        const map = page.locator('.maplibregl-canvas')
        await expect(map).toBeVisible()
        await expect
          .poll(async () => {
            const screenshot = await map.screenshot({ scale: 'css' })
            return page.evaluate(async (encoded) => {
              const image = new Image()
              image.src = 'data:image/png;base64,' + encoded
              await image.decode()
              const canvas = document.createElement('canvas')
              canvas.width = image.width
              canvas.height = image.height
              const context = canvas.getContext('2d')!
              context.drawImage(image, 0, 0)
              const { data } = context.getImageData(
                0,
                0,
                image.width,
                image.height
              )
              let background = 0
              for (let i = 0; i < data.length; i += 4) {
                if (
                  data[i] === 237 &&
                  data[i + 1] === 241 &&
                  data[i + 2] === 234
                )
                  background++
              }
              return background > (image.width * image.height) / 2
            }, screenshot.toString('base64'))
          })
          .toBe(true)
        await page.getByRole('button', { name: 'Show topology' }).click()
        await expect(
          page.getByRole('heading', { name: 'Same source topology' })
        ).toBeVisible()
        await expect(map).toBeHidden()
        await expect.poll(() => canvasHasPaint(canvases.first())).toBe(true)
      }
      await expect(
        page
          .getByRole('navigation', { name: 'Example documentation' })
          .getByRole('link', { name: 'Read the guide' })
      ).toHaveAttribute('href', example.guidePath ?? '/docs/examples/')
      await expectPlaygroundLink(
        page
          .getByRole('navigation', { name: 'Example documentation' })
          .getByRole('link', { name: 'Playground', exact: true })
      )
      expect(errors).toEqual([])
    })
  }

  for (const id of [
    'vanilla-geographic-infrastructure',
    'react-geographic-infrastructure'
  ]) {
    test(`gallery opens ${id} with painted topology after a map worker 404`, async ({
      page
    }) => {
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.route(openFreeMapStyle, (route) => route.abort())
      await page.route(mapWorkerPath, (route) =>
        route.fulfill({
          status: 404,
          contentType: 'text/html',
          body: 'Missing worker'
        })
      )
      await page.goto('/gallery/')
      await page
        .locator(`[data-example-id="${id}"]`)
        .getByRole('link', { name: /^Open example:/ })
        .click()
      await expect(page.locator('#basemap-status')).toHaveText(
        'The map renderer could not load. Showing the source topology.'
      )
      await expect(
        page.getByRole('heading', { name: 'Same source topology' })
      ).toBeVisible()
      await expect(
        page.getByRole('button', { name: 'Show map' })
      ).toBeDisabled()
      await expect(page.locator('.maplibregl-canvas')).toBeHidden()
      await expect
        .poll(() => canvasHasPaint(page.locator('#overlay canvas')))
        .toBe(true)
      await page
        .getByRole('searchbox', { name: 'Search services' })
        .fill('Berlin')
      await page.locator('#results button').first().click()
      await expect(page.locator('#detail-content')).toContainText(
        'original ID 0'
      )
      expect(errors).toEqual([])
    })
  }
})

const playgroundPath = '/playground/index.html'

async function expectPlaygroundLink(link: Locator): Promise<void> {
  await expect(link).toBeVisible()
  expect(
    await link.evaluate(
      (anchor: HTMLAnchorElement) => new URL(anchor.href).pathname
    )
  ).toBe(playgroundPath)
}

/** Demo pages move their links into a menu on phones. */
async function openDemoLinks(page: Page): Promise<Locator> {
  const links = page.getByRole('navigation', { name: 'Example documentation' })
  if (page.viewportSize()!.width <= 1060) {
    await expect(links).toBeHidden()
    await page.getByRole('button', { name: 'Menu', exact: true }).click()
  }
  await expect(links).toBeVisible()
  return links
}

async function expectPlayground(page: Page): Promise<void> {
  await expect(page).toHaveURL(
    new RegExp(`${playgroundPath.replaceAll('.', '\\.')}$`)
  )
  await expect(page.getByText('14 nodes, 15 edges')).toBeVisible()
  await expect(page.locator('.graph canvas').first()).toBeVisible()
  await expect(
    page
      .getByRole('navigation', {
        name: 'Example documentation',
        includeHidden: true
      })
      .getByRole('link', {
        name: 'Playground',
        exact: true,
        includeHidden: true
      })
  ).toHaveAttribute('aria-current', 'page')
}

for (const path of ['/', '/gallery/'])
  test(`the footer of ${path} leads to contributing and feature ideas`, async ({
    page
  }) => {
    await page.goto(path)
    const footer = page.getByRole('navigation', { name: 'Project links' })
    await expect(
      footer.getByRole('link', { name: 'Suggest a feature' })
    ).toHaveAttribute(
      'href',
      'https://github.com/kwitosse/graphspotlight/discussions/categories/ideas'
    )
    await footer.getByRole('link', { name: 'Contribute' }).click()
    await expect(page).toHaveURL(/\/docs\/contributing\.html$/)
    await expect(
      page.getByRole('heading', { level: 1, name: 'Contributing' })
    ).toBeVisible()
  })

for (const width of [1280, 1200, 960, 768, 767, 390, 320]) {
  test(`persistent Playground entry from gallery and demo at ${width}px`, async ({
    page
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/gallery/')
    const primary = page
      .getByRole('navigation', { name: 'Primary', exact: true })
      .getByRole('link', { name: 'Playground', exact: true })
    const footer = page
      .getByRole('navigation', { name: 'Project links' })
      .getByRole('link', { name: 'Playground', exact: true })
    if (width <= 1160) {
      await expect(primary).toBeHidden()
      await page.getByRole('button', { name: 'Menu', exact: true }).click()
    }
    await expectPlaygroundLink(primary)
    await expectPlaygroundLink(footer)
    await page.screenshot({
      path: testInfo.outputPath('gallery-navigation.png'),
      animations: 'disabled'
    })
    await primary.focus()
    await primary.press('Enter')
    await expectPlayground(page)
    await page.screenshot({
      path: testInfo.outputPath('playground.png'),
      animations: 'disabled'
    })
    const documentation = await openDemoLinks(page)
    await expect(
      documentation.getByRole('link', { name: 'Read the guide' })
    ).toHaveAttribute('href', '/docs/guides/playground.html')
    await expect(
      documentation.getByRole('link', { name: 'View source' })
    ).toHaveAttribute('href', '/source/examples/playground/src/App.tsx.html')
    await documentation
      .getByRole('link', { name: 'Examples', exact: true })
      .click()
    await expect(page).toHaveURL(/\/gallery\/#examples$/)
    await page.goBack()
    await expectPlayground(page)
    await page.goForward()
    await expect(page).toHaveURL(/\/gallery\/#examples$/)
    await footer.click()
    await expectPlayground(page)

    await page.goto('/vanilla/first-graph/index.html')
    const revisionResponse = await page.request.get('/revision.txt')
    expect(revisionResponse.ok()).toBe(true)
    const revision = (await revisionResponse.text()).trim()
    expect(revision).toMatch(/^(local|[a-f0-9]{40})$/)
    const demo = await openDemoLinks(page)
    const entry = demo.getByRole('link', { name: 'Playground', exact: true })
    await expectPlaygroundLink(entry)
    await expect(entry).not.toHaveAttribute('aria-current', 'page')
    await expect(
      demo.getByRole('link', { name: 'Read the guide' })
    ).toHaveAttribute('href', '/docs/getting-started/vanilla-payments.html')
    await expect(
      demo.getByRole('link', { name: 'View source' })
    ).toHaveAttribute(
      'href',
      `/source/revisions/${revision}/examples/vanilla/first-graph/src/main.ts.html`
    )
    await entry.click()
    await expectPlayground(page)
    await page.goBack()
    await expect(page).toHaveURL(/\/vanilla\/first-graph\/index.html$/)
    // The browser may restore the page with its menu open or closed.
    if (!(await demo.isVisible())) await openDemoLinks(page)
    await expect(
      demo.getByRole('link', { name: 'Examples', exact: true })
    ).toBeVisible()
    await page.goForward()
    await expectPlayground(page)
  })

  test(`persistent Playground entry from direct docs with native return at ${width}px`, async ({
    page,
    browserName
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 })
    const docsPath = '/docs/getting-started/react.html'
    await page.goto(docsPath)
    await expect(page.locator('.vp-doc h1')).toBeVisible()
    const mobile = width < 1200
    const menu = page.getByRole('button', {
      name: 'Menu',
      exact: true
    })
    if (mobile) {
      await menu.focus()
      await menu.press('Enter')
      await expect(menu).toHaveAttribute('aria-expanded', 'true')
    }
    const navigation = page.locator(mobile ? '#VPNavScreen' : '.VPNavBar')
    const entry = navigation.getByRole('link', {
      name: 'Playground',
      exact: true
    })
    await expectPlaygroundLink(entry)
    await expect(entry).toHaveAttribute('target', '_self')
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBeLessThanOrEqual(width + 1)
    if (mobile) {
      // With default macOS keyboard settings, Option-Tab includes native links.
      const tabKey =
        browserName === 'webkit' && platform() === 'darwin' ? 'Alt+Tab' : 'Tab'
      for (
        let step = 0;
        step < 30 &&
        !(await entry.evaluate(
          (element) => element === document.activeElement
        ));
        step++
      ) {
        await page.keyboard.press(tabKey)
      }
      await expect(entry).toBeFocused()
    } else {
      await entry.focus()
    }
    await page.screenshot({
      path: testInfo.outputPath('docs-navigation.png'),
      animations: 'disabled'
    })
    await entry.press('Enter')
    await expectPlayground(page)
    await page.goBack()
    await expect(page).toHaveURL(
      new RegExp(`${docsPath.replaceAll('.', '\\.')}$`)
    )
    await expect(page.locator('.vp-doc h1')).toBeVisible()
    await page.goForward()
    await expectPlayground(page)

    // Preserve the independent Home return, including menu dismissal.
    await page.goto(docsPath)
    if (mobile) {
      await menu.click()
      await expect(menu).toHaveAttribute('aria-expanded', 'true')
      await menu.press('Enter')
      await expect(menu).toHaveAttribute('aria-expanded', 'false')
      await expect(page.locator('#VPNavScreen')).toBeHidden()
      await menu.press('Enter')
    }
    await navigation
      .getByRole('link', {
        name: 'Home',
        exact: true
      })
      .click()
    await expect(page).toHaveURL('/')
    await page.goBack()
    await expect(page.locator('.vp-doc h1')).toBeVisible()
  })
}

test.describe('primary destinations on a fresh visit', () => {
  test.use({ hasTouch: true })
  const paths = [
    '/gallery/#examples',
    '/docs/getting-started/react.html',
    '/docs/api/reference/functions/_graphspotlight_engine.createGraphEngine.html',
    '/storybook/?path=/story/visuals-demos--vanilla-waterpipe'
  ]
  for (const width of [320, 390, 1360]) {
    for (const path of paths) {
      test(`keeps Home reachable from ${path} after scrolling at ${width}px`, async ({
        page
      }) => {
        await page.setViewportSize({ width, height: width === 320 ? 640 : 844 })
        await page.goto(path)
        const story = path.startsWith('/storybook/')
        const surface = story
          ? page.frameLocator('#storybook-preview-iframe')
          : page
        if (story) {
          await expect(
            surface.locator('.surface canvas').first()
          ).toBeInViewport({ ratio: 0.98 })
        }
        const root = surface.locator('html')
        await root.evaluate((el) =>
          el.scrollTo({ top: el.scrollHeight, behavior: 'instant' })
        )
        if (!story && width < 900) {
          const menu = page.getByRole('button', { name: 'Menu', exact: true })
          await expect(menu).toBeInViewport()
          await menu.tap()
        }
        const nav = surface.getByRole('navigation', {
          name: 'Primary',
          exact: true
        })
        await expect(nav).toBeInViewport()
        if (story && width < 500)
          await nav.getByRole('button', { name: 'Menu' }).tap()
        const links = nav.getByRole('link').filter({ hasText: /\S/ })
        await expect(links).toHaveText([
          'Home',
          'Docs',
          'Examples',
          'Playground',
          'API',
          'Storybook',
          'Blog',
          'GitHub'
        ])
        expect(
          await links.evaluateAll((items) =>
            items.map((item) => {
              const link = new URL(
                item.getAttribute('href')!,
                'https://example.org/preview' + location.pathname
              )
              return link.origin === 'https://example.org'
                ? link.pathname + link.hash
                : link.href
            })
          )
        ).toEqual(
          [
            '/',
            '/docs/',
            '/gallery/#examples',
            '/playground/index.html',
            '/docs/api/reference/index.html',
            '/storybook/',
            '/blog/'
          ]
            .map((value) => '/preview' + value)
            .concat('https://github.com/kwitosse/graphspotlight')
        )
        expect(
          await root.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)
        ).toBe(true)
        // The links never pan sideways, on any page.
        expect(
          await nav.evaluate((el) =>
            [el, ...el.querySelectorAll('*')].every(
              (part) =>
                getComputedStyle(part).overflowX !== 'auto' ||
                part.scrollWidth <= part.clientWidth
            )
          )
        ).toBe(true)
        const last = links.last()
        await last.focus()
        await expect(last).toBeInViewport({ ratio: 0.98 })
        await links.first().focus()
        await expect(links.first()).toBeInViewport({ ratio: 0.98 })
        await links.first().tap()
        await expect(page).toHaveURL('/')
        await expect(page.locator('#hero-graph')).toBeVisible()
      })
    }
  }
})

test('Gallery restores the search and applicable filters from the originating gallery', async ({
  page
}) => {
  const query = 'Explore with the keyboard'
  const demo = '/vanilla/exploration/index.html'
  const gallery = page
    .getByRole('navigation', { name: 'Example documentation' })
    .getByRole('link', { name: 'Examples', exact: true })
  await page.goto(
    '/gallery/?section=vanilla&task=explore&feature=selection#examples'
  )
  const input = page.locator('#example-search')
  await input.fill(query)
  await page
    .getByRole('link', { name: 'Open example: ' + query, exact: true })
    .click()
  await expect(page).toHaveURL(demo)
  await gallery.click()
  await expect(input).toHaveValue(query)
  await expect(
    page.locator('#example-tasks [data-task="interaction"]')
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#example-feature')).toHaveValue('selection')
  await expect(
    page.locator('#example-filters [data-section="vanilla"]')
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(
    page.getByRole('link', { name: 'Open example: ' + query, exact: true })
  ).toBeVisible()
})

test('direct demo links ignore untrusted gallery return destinations', async ({
  page,
  baseURL
}) => {
  const demo = '/vanilla/exploration/index.html'
  const link = page.locator('.example-bar [data-gallery-filters]')
  const standard = new URL('/gallery/#examples', baseURL).href
  for (const referer of [
    undefined,
    'https://example.org/gallery/?q=external',
    new URL('/wrong/gallery/?q=other', baseURL).href,
    new URL(
      '/gallery/?task=invalid&feature=invalid&section=other&next=https://example.org',
      baseURL
    ).href
  ]) {
    await page.goto(demo + '?returnTo=https://example.org/', { referer })
    expect(await link.evaluate((a: HTMLAnchorElement) => a.href)).toBe(standard)
  }
})

test('the menu of the narrow Storybook header opens every destination', async ({
  page,
  browserName
}) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/storybook/?path=/story/api-index--browse-exports')
  const frame = page.frameLocator('#storybook-preview-iframe')
  const nav = frame.getByRole('navigation', { name: 'Primary' })
  const tab =
    browserName === 'webkit' && platform() === 'darwin' ? 'Alt+Tab' : 'Tab'
  const menu = nav.getByRole('button', { name: 'Menu' })
  await expect(nav.getByRole('link')).toHaveCount(0)
  await menu.press('Enter')
  await expect(menu).toHaveAttribute('aria-expanded', 'true')
  await nav.getByRole('link', { name: 'Home', exact: true }).focus()
  for (const name of [
    'Docs',
    'Examples',
    'Playground',
    'API',
    'Storybook',
    'Blog'
  ]) {
    await page.keyboard.press(tab)
    const item = nav.getByRole('link', { name, exact: true })
    await expect(item).toBeFocused()
    await expect(item).toBeInViewport({ ratio: 0.98 })
    await expect(item).toHaveCSS('outline-style', 'solid')
  }
  await page.keyboard.press('Escape')
  await expect(nav.getByRole('link')).toHaveCount(0)
  await expect(menu).toBeFocused()
})

for (const colorScheme of ['light', 'dark'] as const)
  test(`the docs footer shows its ${colorScheme} logo`, async ({ page }) => {
    await page.emulateMedia({ colorScheme })
    await page.goto('/docs/')
    const logos = page.locator('.docs-footer img')
    await expect(logos.and(page.locator(`.${colorScheme}`))).toBeVisible()
    await expect(logos.filter({ visible: true })).toHaveCount(1)
  })
