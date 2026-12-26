import { expect, test, type Locator, type Page } from '@playwright/test'

const story =
  '/storybook/iframe.html?id=linked-graph-views--compare-views&viewMode=story'

function views(page: Page) {
  return {
    overview: page.getByRole('region', { name: 'Overview', exact: true }),
    review: page.getByRole('region', { name: 'Review', exact: true })
  }
}

async function readCamera(view: Locator) {
  const value = await view.getAttribute('data-camera')
  return JSON.parse(value!) as {
    center: { x: number; y: number }
    zoom: number
  }
}

async function visualSize(view: Locator) {
  const value = await view.getAttribute('data-size')
  return JSON.parse(value!) as { width: number; height: number }
}

async function paintedGraph(view: Locator) {
  const canvas = view.locator('canvas').first()
  await expect(canvas).toBeVisible()
  await expect
    .poll(() =>
      canvas.evaluate((element: HTMLCanvasElement) => {
        const pixels = element
          .getContext('2d')!
          .getImageData(0, 0, element.width, element.height).data
        for (let i = 3; i < pixels.length; i += 4)
          if (
            pixels[i] === 255 &&
            pixels[i - 3] === 181 &&
            pixels[i - 2] === 222 &&
            pixels[i - 1] === 211
          )
            return true
        return false
      })
    )
    .toBe(true)
}

async function clickWorld(page: Page, view: Locator, x: number, y: number) {
  const box = (await view.locator('canvas').first().boundingBox())!
  const { center, zoom } = await readCamera(view)
  await page.mouse.click(
    box.x + box.width / 2 + (x - center.x) * zoom,
    box.y + box.height / 2 + (y - center.y) * zoom
  )
}

test('linked-graph-views uses independent inputs, shared world cameras and filtered source IDs', async ({
  page
}) => {
  await page.goto(story)
  const { overview, review } = views(page)
  const cameraLink = page.getByRole('checkbox', { name: 'Link cameras' })
  const selectionLink = page.getByRole('checkbox', { name: 'Link selection' })
  const filter = page.getByRole('checkbox', { name: 'Hide Archive in Review' })
  await paintedGraph(overview)
  await paintedGraph(review)
  await expect(cameraLink).not.toBeChecked()
  await expect(selectionLink).not.toBeChecked()
  const overviewSize = await visualSize(overview)
  const reviewSize = await visualSize(review)
  expect(overviewSize.width).toBeGreaterThan(reviewSize.width)
  expect(overviewSize.height).toBeGreaterThan(reviewSize.height)

  const initialReview = await readCamera(review)
  await overview.getByRole('button', { name: 'Pan right' }).click()
  expect((await readCamera(overview)).center.x).toBeGreaterThan(0)
  expect(await readCamera(review)).toEqual(initialReview)
  await expect(review).toHaveAttribute('data-camera-copies', '0')

  await cameraLink.check()
  expect(await readCamera(review)).toEqual(await readCamera(overview))
  await expect(review).toHaveAttribute('data-camera-copies', '1')
  await expect(review).toHaveAttribute('data-camera-intents', '0')
  await review.getByRole('button', { name: 'Zoom in' }).click()
  expect(await readCamera(overview)).toEqual(await readCamera(review))
  await expect(overview).toHaveAttribute('data-camera-copies', '1')
  await expect(overview).toHaveAttribute('data-camera-intents', '1')
  await expect(review).toHaveAttribute('data-camera-copies', '1')
  expect(await visualSize(overview)).toEqual(overviewSize)
  expect(await visualSize(review)).toEqual(reviewSize)

  const reviewGraph = review.locator('canvas').first()
  await reviewGraph.hover()
  await page.mouse.wheel(0, -110)
  await expect(review).toHaveAttribute('data-camera-intents', '2')
  await expect(overview).toHaveAttribute('data-camera-copies', '2')
  await expect(overview).toHaveAttribute('data-camera-intents', '1')
  expect(await readCamera(overview)).toEqual(await readCamera(review))

  const beforeResize = await readCamera(overview)
  await page.setViewportSize({ width: 1080, height: 800 })
  await expect
    .poll(async () => (await visualSize(overview)).width)
    .toBeLessThan(overviewSize.width)
  await expect
    .poll(async () => (await visualSize(review)).width)
    .toBeLessThan(reviewSize.width)
  expect(await readCamera(overview)).toEqual(beforeResize)
  expect(await readCamera(review)).toEqual(beforeResize)
  await expect(overview).toHaveAttribute('data-camera-copies', '2')
  await expect(review).toHaveAttribute('data-camera-copies', '1')

  await page.getByRole('button', { name: 'Reset comparison' }).click()
  await clickWorld(page, overview, -82, -28)
  await expect(overview.getByRole('status')).toHaveText('Selected: node intake')
  await expect(review.getByRole('status')).toHaveText('Selected: None')
  await selectionLink.check()
  await expect(review.getByRole('status')).toHaveText('Selected: node intake')
  await expect(review).toHaveAttribute('data-selection-intents', '0')
  await expect(review).toHaveAttribute('data-selection-copies', '1')

  await overview
    .getByRole('combobox', { name: 'Select node' })
    .selectOption('archive')
  await expect(overview.getByRole('status')).toHaveText(
    'Selected: node archive'
  )
  await expect(review.getByRole('status')).toHaveText(
    'Selected: None. Hidden here: node archive'
  )
  await expect(review.getByRole('option', { name: 'Archive' })).toHaveCount(0)
  await filter.uncheck()
  await expect(review.getByRole('status')).toHaveText('Selected: node archive')
  await expect(review).toHaveAttribute('data-selection-intents', '0')
  await review
    .getByRole('combobox', { name: 'Select node' })
    .selectOption('publish')
  await expect(overview.getByRole('status')).toHaveText(
    'Selected: node publish'
  )
  await expect(overview).toHaveAttribute('data-selection-intents', '2')
  await expect(overview).toHaveAttribute('data-selection-copies', '1')
  await expect(review).toHaveAttribute('data-selection-intents', '1')
  await expect(review).toHaveAttribute('data-selection-copies', '2')

  await selectionLink.uncheck()
  await overview.getByRole('button', { name: 'Clear selection' }).click()
  await expect(review.getByRole('status')).toHaveText('Selected: node publish')
  await page.getByRole('button', { name: 'Reset comparison' }).click()
  await expect(cameraLink).not.toBeChecked()
  await expect(selectionLink).not.toBeChecked()
  await expect(filter).toBeChecked()
  await expect(overview.getByRole('status')).toHaveText('Selected: None')
  await expect(review.getByRole('status')).toHaveText('Selected: None')
  expect(await readCamera(overview)).toEqual({
    center: { x: 0, y: 0 },
    zoom: 1
  })
  expect(await readCamera(review)).toEqual(initialReview)

  await selectionLink.check()
  await clickWorld(page, overview, 41, -29.5)
  await expect(overview.getByRole('status')).toHaveText(
    'Selected: edge review-publish'
  )
  await expect(review.getByRole('status')).toHaveText(
    'Selected: edge review-publish'
  )
})

test('relink keeps a filtered selection from the last view that chose it', async ({
  page
}) => {
  await page.goto(story)
  const { overview, review } = views(page)
  const link = page.getByRole('checkbox', { name: 'Link selection' })
  const filter = page.getByRole('checkbox', { name: 'Hide Archive in Review' })
  const overviewStatus = overview.getByRole('status')
  const reviewStatus = review.getByRole('status')
  const selectedEdge = 'Selected: edge review-archive'
  const hiddenEdge = 'Selected: None. Hidden here: edge review-archive'
  await paintedGraph(overview)
  await paintedGraph(review)
  await link.check()
  await filter.uncheck()
  await clickWorld(page, review, 19.5, 5)
  await expect(overviewStatus).toHaveText(selectedEdge)
  await expect(reviewStatus).toHaveText(selectedEdge)

  await filter.check()
  await expect(reviewStatus).toHaveText(hiddenEdge)
  await link.uncheck()
  await expect(reviewStatus).toHaveText('Selected: None')
  await expect(overviewStatus).toHaveText(selectedEdge)
  await link.check()
  await expect(overviewStatus).toHaveText(selectedEdge)
  await expect(reviewStatus).toHaveText(hiddenEdge)
  await filter.uncheck()
  await expect(reviewStatus).toHaveText(selectedEdge)

  // If the peer is revealed while unlinked, relinking projects onto it too.
  await filter.check()
  await link.uncheck()
  await filter.uncheck()
  await expect(reviewStatus).toHaveText('Selected: None')
  await link.check()
  await expect(reviewStatus).toHaveText(selectedEdge)
  await expect(overviewStatus).toHaveText(selectedEdge)
  await expect(overview).toHaveAttribute('data-selection-intents', '0')
  await expect(review).toHaveAttribute('data-selection-intents', '1')
})

test('the last independent choice or clear wins on relink, including equal node and edge IDs', async ({
  page
}) => {
  await page.goto(story)
  const { overview, review } = views(page)
  const link = page.getByRole('checkbox', { name: 'Link selection' })
  const overviewStatus = overview.getByRole('status')
  const reviewStatus = review.getByRole('status')
  const chooseArchive = () =>
    overview
      .getByRole('combobox', { name: 'Select node' })
      .selectOption('archive')
  await paintedGraph(overview)
  await paintedGraph(review)

  // The existing Intake → Review edge and the Archive node both use "archive".
  await chooseArchive()
  await clickWorld(page, review, -41, -33.5)
  await expect(overviewStatus).toHaveText('Selected: node archive')
  await expect(reviewStatus).toHaveText('Selected: edge archive')
  await link.check()
  await expect(overviewStatus).toHaveText('Selected: edge archive')
  await expect(reviewStatus).toHaveText('Selected: edge archive')
  await expect(overview).toHaveAttribute('data-selection-intents', '1')
  await expect(review).toHaveAttribute('data-selection-intents', '1')

  await link.uncheck()
  await chooseArchive()
  await expect(reviewStatus).toHaveText('Selected: edge archive')
  await link.check()
  await expect(overviewStatus).toHaveText('Selected: node archive')
  await expect(reviewStatus).toHaveText(
    'Selected: None. Hidden here: node archive'
  )
  await expect(overview).toHaveAttribute('data-selection-intents', '2')
  await expect(review).toHaveAttribute('data-selection-intents', '1')

  // Review is already visibly empty. Its explicit clear still replaces intent.
  await link.uncheck()
  await review.getByRole('button', { name: 'Clear selection' }).click()
  await expect(overviewStatus).toHaveText('Selected: node archive')
  await link.check()
  await expect(overviewStatus).toHaveText('Selected: None')
  await expect(reviewStatus).toHaveText('Selected: None')
  await expect(overview).toHaveAttribute('data-selection-intents', '2')
  await expect(review).toHaveAttribute('data-selection-intents', '2')

  await chooseArchive()
  await page.getByRole('button', { name: 'Reset comparison' }).click()
  await expect(link).not.toBeChecked()
  await link.check()
  await expect(overviewStatus).toHaveText('Selected: None')
  await expect(reviewStatus).toHaveText('Selected: None')
  await expect(overview).toHaveAttribute('data-selection-intents', '3')
  await expect(review).toHaveAttribute('data-selection-intents', '2')
})

test.describe('linked-graph-views mobile', () => {
  test.use({
    viewport: { width: 390, height: 700 },
    hasTouch: true,
    // Firefox has no mobile mode.
    isMobile: ({ browserName }, use) => use(browserName !== 'firefox')
  })

  test('stacks the graphs and keeps both sets of controls available without horizontal scrolling', async ({
    page
  }) => {
    await page.goto(story)
    const { overview, review } = views(page)
    await paintedGraph(overview)
    await paintedGraph(review)
    const first = (await overview.boundingBox())!
    const second = (await review.boundingBox())!
    expect(second.y).toBeGreaterThanOrEqual(first.y + first.height)
    for (const view of [overview, review])
      expect(
        await view.evaluate((element) => element.scrollWidth)
      ).toBeLessThanOrEqual(
        await view.evaluate((element) => element.clientWidth)
      )
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBeLessThanOrEqual(390)
    await page.getByRole('checkbox', { name: 'Link cameras' }).check()
    await review.getByRole('button', { name: 'Pan left' }).tap()
    expect(await readCamera(overview)).toEqual(await readCamera(review))
    await page.getByRole('checkbox', { name: 'Link selection' }).check()
    await review
      .getByRole('combobox', { name: 'Select node' })
      .selectOption('intake')
    await expect(overview.getByRole('status')).toHaveText(
      'Selected: node intake'
    )
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBeLessThanOrEqual(390)
  })
})
