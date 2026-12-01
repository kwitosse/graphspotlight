import { existsSync, readFileSync } from 'node:fs'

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

test('task groups filter independently of the platform and restore on Back', async ({
  page
}) => {
  await page.goto('/gallery/?section=react#examples')
  const task = page.getByLabel('Browse by task')
  await task.selectOption('first-graph')
  await expect(page).toHaveURL(/section=react&task=first-graph#examples$/)
  await expect(page.locator('.example-section:visible h3')).toHaveText(
    'First graph'
  )
  const cards = page.locator('#examples-list [data-example-id]')
  await expect(cards).toHaveCount(4)
  await expect(
    page.locator('[data-example-id="react-first-graph"]')
  ).toBeVisible()
  await page.reload()
  await expect(task).toHaveValue('first-graph')
  await task.selectOption('large-graphs')
  await expect(cards).toHaveCount(0)
  await page.goBack()
  await expect(task).toHaveValue('first-graph')
  await expect(cards).toHaveCount(4)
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
  await page.keyboard.press('Tab') // All examples
  await page.keyboard.press('Tab') // Vanilla JavaScript
  await page.keyboard.press('Tab') // React
  await expect(platform).toBeFocused()
  await page.keyboard.press('Space')
  await expect(platform).toBeFocused()
  await expect(platform).toHaveAttribute('aria-pressed', 'true')
  expect(
    await platform.evaluate((button) => getComputedStyle(button).outlineStyle)
  ).toBe('solid')

  await page.keyboard.press('Tab') // Vue
  await page.keyboard.press('Tab') // Performance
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
  await expect(reset).toBeFocused()
  await expect(status).toHaveText(`${manifest.examples.length} examples`)
  await expect(page).toHaveURL(/\?campaign=docs#examples$/)

  await page.goBack()
  await expect(search).toHaveValue('absent-example-xyz')
  await page.goBack()
  await expect(page).toHaveURL(directLink)
  await expect(cards).toHaveCount(1)
  await page.reload()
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
    page.getByRole('button', { name: 'All examples', exact: true })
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
    } else {
      await expect(row.getByText(/Preview unavailable/)).toBeVisible()
    }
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

test('puts search before recommendations and brings filtered cards forward on a phone', async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/gallery/#examples')

  const search = page.getByRole('searchbox', { name: 'Search examples' })
  const recommendations = page.locator('#featured-examples')
  await expect(recommendations).toBeVisible()
  await expect
    .poll(async () => (await search.boundingBox())!.y)
    .toBeLessThan(180)
  expect((await search.boundingBox())!.y).toBeLessThan(
    (await recommendations.boundingBox())!.y
  )

  await search.fill('Basic Vanilla Graph')
  await expect(recommendations).toBeHidden()
  const card = page.locator('[data-example-id="vanilla-basic"]')
  await expect(card).toBeVisible()
  await expect.poll(async () => (await card.boundingBox())!.y).toBeLessThan(560)
  const preview = card.getByRole('img')
  const source = card.getByRole('link', { name: /^View source:/ })
  await expect(preview).toBeVisible()
  expect((await preview.boundingBox())!.y).toBeLessThan(
    (await source.boundingBox())!.y
  )

  await page.goBack()
  await expect(search).toHaveValue('')
  await expect(recommendations).toBeVisible()
  await page.goForward()
  await expect(search).toHaveValue('Basic Vanilla Graph')
  await expect(recommendations).toBeHidden()
})

test('loads static previews at narrow and wide sizes and recovers a broken image', async ({
  page
}) => {
  const url = '/gallery/?q=Basic+Vanilla+Graph#examples'
  await page.goto(url)
  const card = page.locator('[data-example-id="vanilla-basic"]')
  const image = card.getByRole('img', { name: /Basic Vanilla Graph/ })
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
