import chapters from '../../examples/gallery/chapters.json' with { type: 'json' }
import aliases from '../../examples/gallery/chapter-aliases.json' with { type: 'json' }
import { existsSync, readFileSync } from 'node:fs'
import { reloadInPage } from './support/history.js'
import { scrollSettled } from './support/paint.js'

import { expect, test } from '@playwright/test'

const manifest = JSON.parse(
  readFileSync(new URL('../../examples/manifest.json', import.meta.url), 'utf8')
) as {
  examples: {
    id: string
    title: string
    previewPath: string
    sourcePath: string
    guidePath?: string
    features: string[]
  }[]
}

test('a shared React saved views link keeps its original three examples', async ({
  page
}) => {
  await page.goto('/gallery/?section=react&feature=saved-views#examples')
  const cards = page.locator('#examples-list [data-example-id]')
  await expect(cards).toHaveCount(3)
  const ids = await cards.evaluateAll((elements) =>
    elements.map((element) => element.getAttribute('data-example-id')).sort()
  )
  expect(ids).toEqual([
    'react-geographic-infrastructure',
    'react-group-scope',
    'react-saved-queries'
  ])
})

test('categories filter independently of the platform and restore on Back', async ({
  page
}) => {
  await page.goto('/gallery/?section=react#examples')
  const categories = page.getByRole('group', { name: 'Categories' })
  const frameworks = categories.getByRole('button', {
    name: 'Frameworks and performance'
  })
  await frameworks.click()
  await expect(page).toHaveURL(/section=react&task=frameworks#examples$/)
  await expect(page.locator('.example-section:visible h2')).toHaveText(
    'Frameworks and performance'
  )
  const cards = page.locator('#examples-list [data-example-id]')
  await expect(cards).toHaveCount(2)
  await expect(page.locator('[data-example-id="react-basic"]')).toBeVisible()
  await page.reload()
  await expect(frameworks).toHaveAttribute('aria-pressed', 'true')
  await categories.getByRole('button', { name: 'Layouts' }).click()
  await expect(frameworks).toHaveAttribute('aria-pressed', 'false')
  await expect(cards).toHaveCount(1)
  await page.goBack()
  await expect(frameworks).toHaveAttribute('aria-pressed', 'true')
  await expect(cards).toHaveCount(2)
})

test('links with an earlier category name open its current category', async ({
  page
}) => {
  const ids = new Set(chapters.map(({ id }) => id))
  for (const [earlier, current] of Object.entries(aliases)) {
    expect(ids.has(earlier)).toBe(false)
    expect(ids.has(current)).toBe(true)
    await page.goto(`/gallery/?task=${earlier}#examples`)
    await expect(page).toHaveURL(new RegExp(`\\?task=${current}#examples$`))
    await expect(
      page.locator(`#example-tasks [data-task="${current}"]`)
    ).toHaveAttribute('aria-pressed', 'true')
  }
})

test('choosing a category from deep in the list shows its first results', async ({
  page
}) => {
  await page.goto('/gallery/#examples')
  await page
    .locator('#chapter-frameworks')
    .evaluate((node) => node.scrollIntoView({ behavior: 'instant' }))
  await page
    .getByRole('group', { name: 'Categories' })
    .getByRole('button', { name: 'Maps and 3D' })
    .click()
  await expect(
    page.getByRole('heading', { name: 'Maps and 3D', exact: true })
  ).toBeInViewport()
})

test('combines search, platform and feature, with reset and history', async ({
  page
}) => {
  await page.goto('/gallery/?campaign=docs#examples')
  const search = page.getByRole('searchbox', { name: 'Search examples' })
  const platform = page.getByRole('button', { name: 'React', exact: true })
  const feature = page.getByLabel('Feature', { exact: true })
  const status = page.getByRole('search').getByRole('status')
  const cards = page.locator('[data-example-id]')

  await search.focus()
  await page.keyboard.type('dependency')
  await expect(search).toBeFocused()
  await page.keyboard.press('Tab') // All
  await page.keyboard.press('Tab') // TypeScript
  await page.keyboard.press('Tab') // React
  await expect(platform).toBeFocused()
  await page.keyboard.press('Space')
  await expect(platform).toBeFocused()
  await expect(platform).toHaveAttribute('aria-pressed', 'true')
  expect(
    await platform.evaluate((button) => getComputedStyle(button).outlineStyle)
  ).toBe('solid')

  await page.keyboard.press('Tab') // Vue
  await page.keyboard.press('Tab')
  await expect(feature).toBeFocused()
  await page.keyboard.press('m')
  await page.keyboard.press('Enter')
  await expect(feature).toHaveValue('measured-layout')
  await expect(feature).toBeFocused()
  await expect(cards).toHaveCount(1)
  await expect(cards).toHaveAttribute(
    'data-example-id',
    'react-dependency-flow'
  )
  await expect(status).toHaveText('1 example')
  await expect(page).toHaveURL(
    /campaign=docs&q=dependency&section=react&feature=measured-layout#examples$/
  )

  const directLink = page.url()
  await search.fill('absent-example-xyz')
  await expect(status).toHaveText('0 examples')
  await expect(page.getByText(/Try a shorter search/)).toBeVisible()
  await expect(cards).toHaveCount(0)
  const reset = page.getByRole('button', { name: 'Reset filters' })
  await reset.focus()
  await page.keyboard.press('Enter')
  await expect(reset).toBeHidden()
  await expect(search).toBeFocused()
  await expect(status).toHaveText(`${manifest.examples.length} examples`)
  await expect(page).toHaveURL(/\?campaign=docs#examples$/)

  await page.goBack()
  await expect(search).toHaveValue('absent-example-xyz')
  await page.goBack()
  await expect(page).toHaveURL(directLink)
  await expect(cards).toHaveCount(1)
  await reloadInPage(page)
  await expect(platform).toHaveAttribute('aria-pressed', 'true')
  await expect(feature).toHaveValue('measured-layout')
  await expect(search).toHaveValue('dependency')
  await page.goForward()
  await expect(status).toHaveText('0 examples')
  await page.goto(directLink)
  await expect(status).toHaveText('1 example')
})

test('derives catalogue entries and filters from the manifest', async ({
  page
}) => {
  await page.goto('/gallery/?section=unknown&feature=unknown&q=%20#examples')
  await expect(page).toHaveURL(/\/gallery\/#examples$/)
  await expect(
    page.getByRole('button', { name: 'All', exact: true })
  ).toHaveAttribute('aria-pressed', 'true')
  const ids = await page
    .locator('[data-example-id]')
    .evaluateAll((cards) =>
      cards.map((card) => card.getAttribute('data-example-id')).sort()
    )
  expect(ids).toEqual(manifest.examples.map(({ id }) => id).sort())
  const expectedFeatures = [
    ...new Set(manifest.examples.flatMap(({ features }) => features))
  ].sort()
  expect(
    await page
      .locator('#example-feature option')
      .evaluateAll((options: HTMLOptionElement[]) =>
        options
          .map(({ value }) => value)
          .filter(Boolean)
          .sort()
      )
  ).toEqual(expectedFeatures)
  await expect(page.getByRole('search').getByRole('status')).toHaveText(
    `${ids.length} examples`
  )

  async function verifyExample(example: (typeof manifest.examples)[number]) {
    const row = page.locator(`[data-example-id="${example.id}"]`)
    const previewFile = new URL(
      `../../examples/gallery/previews/${example.id}.webp`,
      import.meta.url
    )
    if (existsSync(previewFile)) {
      const image = row.getByRole('img')
      await expect(image).toHaveAttribute('loading', 'lazy')
      const src = await image.getAttribute('src')
      expect(src).toMatch(/\.webp$/)
      const response = await page.request.get(new URL(src!, page.url()).href)
      expect(response.ok(), src!).toBe(true)
      expect(await response.body()).toEqual(readFileSync(previewFile))
      await response.dispose()
      await expect(row.locator('.example-preview img.dark')).toHaveCount(
        existsSync(new URL(`dark/${example.id}.webp`, previewFile)) ? 1 : 0
      )
    } else {
      await expect(row.getByText(/Preview unavailable/)).toBeVisible()
    }
    await expect(row.getByRole('heading')).toHaveText(example.title)
    for (const [name, path] of [
      ['Open example', example.previewPath],
      ['View source', `../source/${example.sourcePath}.html`],
      ['Read guide', example.guidePath ?? '../docs/examples/']
    ] as const) {
      const link = row.getByRole('link', { name: `${name}: ${example.title}` })
      await expect(link).toHaveAttribute('href', path)
      const response = await page.request.get(new URL(path, page.url()).href)
      expect(response.ok(), path).toBe(true)
      if (name === 'View source') {
        // The viewer links its byte-identical raw file.
        const raw = await page.request.get(
          new URL(path.replace(/\.html$/, ''), page.url()).href
        )
        expect(await raw.body()).toEqual(
          readFileSync(new URL(`../../${example.sourcePath}`, import.meta.url))
        )
        await raw.dispose()
        expect(await response.text()).toContain('data-raw-source')
      } else {
        expect(await response.text(), path).toMatch(/<title>[^<]+<\/title>/i)
      }
      await response.dispose()
    }
  }

  // Verify every entry with bounded request concurrency. Long catalogues can
  // take the entire test budget when all independent asset requests queue.
  const parallelEntries = 6
  for (
    let index = 0;
    index < manifest.examples.length;
    index += parallelEntries
  )
    await Promise.all(
      manifest.examples.slice(index, index + parallelEntries).map(verifyExample)
    )
})

test('leads with the apps, jumps to search and brings filtered cards forward on a phone', async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/gallery/#examples')

  const search = page.getByRole('searchbox', { name: 'Search examples' })
  const apps = page.getByRole('region', { name: 'Apps' })
  const tour = page.locator('#featured-examples')
  const firstApp = apps.locator('.showcase-card').first()
  await expect(firstApp).toBeInViewport({ ratio: 0.5 })
  await expect(tour).toBeVisible()
  const jump = page.getByRole('link', { name: 'Search all examples' })
  await expect.poll(async () => (await jump.boundingBox())!.y).toBeLessThan(400)
  await jump.click()
  await expect(search).toBeInViewport()

  // The apps above the search disappear without moving it out of reach.
  await search.fill('Mount the engine without a framework')
  await expect(apps).toBeHidden()
  await expect(tour).toBeHidden()
  await expect(search).toBeInViewport()
  const card = page.locator('[data-example-id="vanilla-basic"]')
  await expect(card).toBeVisible()
  await expect.poll(async () => (await card.boundingBox())!.y).toBeLessThan(720)
  const preview = card.getByRole('img')
  const source = card.getByRole('link', { name: /^View source:/ })
  await expect(preview).toBeVisible()
  // Previews fill the width of the phone.
  expect((await preview.boundingBox())!.width).toBeGreaterThan(270)
  expect((await preview.boundingBox())!.y).toBeLessThan(
    (await source.boundingBox())!.y
  )

  await page.goBack()
  await expect(search).toHaveValue('')
  await expect(apps).toBeVisible()
  await expect(tour).toBeVisible()
  await page.goForward()
  await expect(search).toHaveValue('Mount the engine without a framework')
  await expect(apps).toBeHidden()
  await expect(tour).toBeHidden()
})

test('filtering from the list keeps the search where it was', async ({
  page
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/gallery/')
  await page.getByRole('link', { name: 'Search all examples' }).click()
  const search = page.getByRole('searchbox', { name: 'Search examples' })
  await expect(search).toBeInViewport()
  const top = async () => (await search.boundingBox())!.y
  const before = await top()
  await search.fill('layout')
  await expect(page.locator('#apps')).toBeHidden()
  await expect
    .poll(async () => Math.abs((await top()) - before))
    .toBeLessThan(1)
  await search.fill('')
  await expect(page.locator('#apps')).toBeVisible()
  await expect
    .poll(async () => Math.abs((await top()) - before))
    .toBeLessThan(1)
})

test('the whole card opens its example', async ({ page }) => {
  await page.goto('/gallery/?q=Mount+the+engine+without+a+framework#examples')
  await page
    .locator('[data-example-id="vanilla-basic"] .example-preview')
    .click({ force: true })
  await expect(page.locator('body')).toHaveAttribute(
    'data-example-id',
    'vanilla-basic'
  )
})

test('every app in the gallery opens a working page', async ({ page }) => {
  await page.goto('/gallery/')
  const links = page.locator('#apps .showcase-card h3 a')
  expect(await links.count()).toBeGreaterThanOrEqual(5)
  for (const href of await links.evaluateAll((all) =>
    all.map((link) => (link as HTMLAnchorElement).href)
  ))
    expect((await page.request.get(href)).ok(), href).toBe(true)
})

test('loads static previews at narrow and wide sizes and recovers a broken image', async ({
  page
}) => {
  const url = '/gallery/?q=Mount+the+engine+without+a+framework#examples'
  await page.goto(url)
  const card = page.locator('[data-example-id="vanilla-basic"]')
  const image = card.getByRole('img', {
    name: /Mount the engine without a framework/
  })
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await image.scrollIntoViewIfNeeded()
    await expect(image).toHaveAttribute('loading', 'lazy')
    await expect
      .poll(() => image.evaluate((node: HTMLImageElement) => node.naturalWidth))
      .toBe(640)
    const size = await image.evaluate((node: HTMLImageElement) => ({
      ratio: node.clientWidth / node.clientHeight,
      naturalRatio: node.naturalWidth / node.naturalHeight,
      fit: getComputedStyle(node).objectFit
    }))
    expect(size.ratio).toBeCloseTo(size.naturalRatio, 1)
    expect(size.fit).toBe('contain')
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBeLessThanOrEqual(width)
  }
  await expect(
    page.locator('#examples-list canvas, #examples-list iframe')
  ).toHaveCount(0)

  const imageUrl = await image.evaluate(
    (node: HTMLImageElement) => node.currentSrc
  )
  await page.route(imageUrl, (route) => route.abort())
  await page.reload()
  await card.scrollIntoViewIfNeeded()
  await expect(card.getByText(/Preview unavailable/)).toBeVisible()
  await expect(image).toHaveCount(0)
  await expect(card.getByRole('link', { name: /Open example/ })).toBeVisible()
})

const searchableFeatures = [
  ...new Set(manifest.examples.flatMap(({ features }) => features))
].filter((feature) => feature.includes('-'))

for (const feature of searchableFeatures) {
  test(`searches visible feature label ${feature} and retains its raw ID after reload`, async ({
    page
  }) => {
    await page.goto('/gallery/#examples')
    const search = page.getByRole('searchbox', { name: 'Search examples' })
    const featureSelect = page.getByLabel('Feature', { exact: true })
    const label = await featureSelect
      .locator('option')
      .evaluateAll(
        (options, value) =>
          options.find(
            (option) => (option as HTMLOptionElement).value === value
          )?.textContent,
        feature
      )
    expect(label).toBeTruthy()
    const expectedIds = manifest.examples
      .filter((example) => example.features.includes(feature))
      .map(({ id }) => id)
      .sort()
    const visibleIds = () =>
      page
        .locator('[data-example-id]')
        .evaluateAll((elements) =>
          elements
            .map((element) => element.getAttribute('data-example-id'))
            .sort()
        )

    await search.fill(label!)
    await expect.poll(visibleIds).toEqual(expect.arrayContaining(expectedIds))
    await featureSelect.selectOption(feature)
    await expect.poll(visibleIds).toEqual(expectedIds)
    await search.fill(feature)
    await expect.poll(visibleIds).toEqual(expectedIds)
    await page.reload()
    await expect(search).toHaveValue(feature)
    await expect(featureSelect).toHaveValue(feature)
    await expect.poll(visibleIds).toEqual(expectedIds)
  })
}

test('the gallery follows the published chapter order and continues into the next topic', async ({
  page
}) => {
  await page.goto('/gallery/#examples')
  const rows = page.locator('#examples-list [data-example-id]')
  expect(
    await rows.evaluateAll((cards) =>
      cards.map((card) => card.getAttribute('data-example-id'))
    )
  ).toEqual(chapters.flatMap((chapter) => chapter.examples))
  const last = chapters[0].examples.at(-1)!
  await page
    .locator(`[data-example-id="${last}"]`)
    .getByRole('link', { name: /^Open example:/ })
    .click()
  const footer = page.getByRole('navigation', {
    name: 'Continue exploring examples'
  })
  await footer.locator('[rel=next]').click()
  await expect(page.locator('body')).toHaveAttribute(
    'data-example-id',
    chapters[1].examples[0]
  )
  // The footer moves down once the graph is there, so a click before misses.
  await expect(
    page.locator('canvas[data-graphora-renderer]').first()
  ).toBeVisible()
  await footer.locator('.chapter-index').click()
  await page.waitForURL(`**/gallery/?task=${chapters[1].id}#examples`)
  await expect(
    page.locator(`#example-tasks [data-task="${chapters[1].id}"]`)
  ).toHaveAttribute('aria-pressed', 'true')
})

for (const width of [320, 1360]) {
  test(`the guided tour opens six working demos and ends at the playground at ${width}px`, async ({
    page
  }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/gallery/#examples')
    const routes = await page
      .locator('.tour nav a')
      .evaluateAll((links) => links.map((a) => a.href))
    expect(new Set(routes).size).toBe(6)
    await page.getByRole('link', { name: 'Start the six-step tour' }).click()
    for (const [i, url] of routes.entries()) {
      await expect(page).toHaveURL(url)
      const panel = page.locator('.tour-step')
      await expect(panel).toBeVisible()
      await expect(panel).toContainText(`Step ${i + 1} of 6`)
      await expect(
        page.locator('canvas[data-graphora-renderer]').first()
      ).toBeVisible()
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth)
      ).toBeLessThanOrEqual(width)
      if (i === 0) {
        await page.getByRole('button', { name: 'Add Payments' }).click()
        await expect(page.locator('#updated')).toContainText('Payments added')
      }
      if (i === 1) {
        const input = page.locator('#records')
        await input.fill(
          (await input.inputValue()).replace('Gateway', 'Edge service')
        )
        await page.getByRole('button', { name: 'Load records' }).click()
        await expect(page.locator('#status')).toContainText('Loaded 3 services')
      }
      if (i === 2) {
        await page.getByRole('button', { name: 'Load neighbors' }).click()
        await expect(page.getByRole('status')).toContainText('Three neighbors')
        await page.getByRole('button', { name: 'Fit graph' }).click()
      }
      if (i === 3) {
        const frontend = page.getByRole('button', { name: 'Frontend only' })
        await frontend.scrollIntoViewIfNeeded()
        await scrollSettled(page)
        await frontend.click()
        await expect(frontend).toHaveAttribute('aria-pressed', 'true')
        await page.getByRole('button', { name: 'All active' }).click()
      }
      if (i === 4) {
        await page.getByText('Trace a path', { exact: true }).click()
        await page.getByLabel('Path source').selectOption('storefront')
        await page.getByLabel('Path target').selectOption('payments')
        await page.getByRole('button', { name: 'Show directed path' }).click()
        await expect(page.locator('.highlight-result')).toContainText(
          'components in the directed path'
        )
      }
      if (i === 5) {
        await page
          .getByRole('button', { name: 'Export PNG', exact: true })
          .click()
        await expect(page.locator('#export-preview')).toBeVisible()
      }
      if (i > 0)
        await expect(panel.locator('[rel=prev]')).toHaveJSProperty(
          'href',
          routes[i - 1]
        )
      if (i < 5) await panel.locator('[rel=next]').click()
      else await panel.getByRole('link', { name: /Try your data/ }).click()
    }
    await expect(page).toHaveURL(/\/playground\/index.html$/)
    await expect(page.locator('.graph canvas').first()).toBeVisible()
  })
}

test('everyday words find examples in any order', async ({ page }) => {
  await page.goto('/gallery/')
  const search = page.locator('#example-search')
  for (const [words, id] of [
    ['dark mode', 'react-service-map'],
    ['timeline', 'react-npm-time-machine'],
    ['graph large', 'performance-medium-graph']
  ]) {
    await search.fill(words!)
    await expect(page.locator(`[data-example-id="${id}"]`)).toBeVisible()
  }
  await search.fill('no such example')
  await expect(
    page.locator('.empty-state').getByRole('link', { name: 'Storybook' })
  ).toBeVisible()
})

test('the search also finds examples that are only in the Storybook', async ({
  page
}) => {
  await page.goto('/gallery/')
  const stories = page.locator('#stories')
  await expect(stories).toBeHidden()
  const search = page.locator('#example-search')
  await search.fill('sankey')
  const link = stories.getByRole('link', { name: 'Draw a Sankey diagram' })
  await expect(link).toBeVisible()
  await expect(page.locator('.empty-state')).toBeHidden()
  await search.fill('')
  await expect(stories).toBeHidden()
  await search.fill('changed last time')
  await expect(
    stories.getByRole('link', { name: 'What changed since last time' })
  ).toBeVisible()
  await search.fill('sankey')
  await link.click()
  // The whole Storybook loads first, which takes long in a slow browser.
  await expect(
    page.frameLocator('#storybook-preview-iframe').locator('canvas').first()
  ).toBeVisible({ timeout: 20_000 })
})

test('pictures of diagrams and tools fit their mode and step aside for a search', async ({
  page
}) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/gallery/')
  for (const [id, pictures] of [
    ['diagrams', 6],
    ['tools', 12]
  ] as const) {
    const section = page.locator('#' + id)
    await expect(section.getByRole('article')).toHaveCount(pictures)
    const picture = section.locator('.shot img:visible').first()
    await picture.scrollIntoViewIfNeeded()
    await expect(picture).toHaveAttribute('src', /-dark/)
    await expect
      .poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBe(800)
  }
  // Every link to the Storybook names an example that exists there.
  const index = await page.request.get('/storybook/index.json')
  const { entries } = (await index.json()) as { entries: object }
  const known = new Set(Object.keys(entries))
  const linked = await page
    .locator('#diagrams a, #tools a, #stories a')
    .evaluateAll((links) =>
      links.map((link) => link.getAttribute('href')!.split('/story/')[1]!)
    )
  expect(linked.length).toBeGreaterThan(100)
  expect(linked.filter((id) => !known.has(id))).toEqual([])
  await page.locator('#example-search').fill('sankey')
  await expect(page.locator('#diagrams')).toBeHidden()
  await expect(page.locator('#tools')).toBeHidden()
})
