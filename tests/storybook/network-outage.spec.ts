import { expect, test, type Locator, type Page } from '@playwright/test'

const storyId = 'network-outage--simulate-outages'
const storyPath =
  '/storybook/iframe.html?id=' + storyId + '&viewMode=story&inspect=outage'
const title = 'Reroute a depot trip'

type Point = { x: number; y: number }
type GraphView = {
  viewport: { width: number; height: number; center: Point; zoom: number }
  positions: Array<{ id: string; position: Point }>
}

function currentView(page: Page) {
  return page.evaluate(() =>
    (
      window as Window & { __graphspotlightOutageView?: () => GraphView }
    ).__graphspotlightOutageView?.()
  )
}

async function readyView(page: Page, canvas: Locator) {
  await expect(canvas).toBeVisible()
  await expect
    .poll(async () => (await currentView(page))?.positions.length)
    .toBe(5)
  await expect
    .poll(async () => {
      const view = await currentView(page)
      const bounds = await canvas.boundingBox()
      return view && bounds
        ? Math.abs(view.viewport.width - bounds.width) +
            Math.abs(view.viewport.height - bounds.height)
        : Infinity
    })
    .toBeLessThan(3)
  return (await currentView(page))!
}

function graphCanvas(page: Page) {
  return page.locator(
    '.outage-canvas canvas[data-graphora-renderer="canvas-2d"]'
  )
}

function screenPosition(view: GraphView, from: string, to: string): Point {
  const start = view.positions.find(({ id }) => id === from)!.position
  const end = view.positions.find(({ id }) => id === to)!.position
  const { width, height, center, zoom } = view.viewport
  return {
    x: ((start.x + end.x) / 2 - center.x) * zoom + width / 2,
    y: ((start.y + end.y) / 2 - center.y) * zoom + height / 2
  }
}

async function expectTarget(
  page: Page,
  {
    reachability,
    minutes,
    throughput,
    route
  }: {
    reachability: string
    minutes: string
    throughput: string
    route: string
  }
) {
  await expect(page.getByTestId('reachability')).toHaveText(reachability)
  await expect(page.getByTestId('minutes')).toHaveText(minutes)
  await expect(page.getByTestId('throughput')).toHaveText(throughput)
  await expect(page.getByTestId('route')).toHaveText(route)
}

const baseline = {
  reachability: 'Reachable',
  minutes: '2 min',
  throughput: '7 units/h',
  route: 'S → A → T'
}
const detour = {
  reachability: 'Reachable',
  minutes: '5 min',
  throughput: '3 units/h',
  route: 'S → B → T'
}
const disconnected = {
  reachability: 'Unreachable',
  minutes: 'No route',
  throughput: '0 units/h',
  route: 'No route'
}
const connectedD = {
  reachability: 'Reachable',
  minutes: '2 min',
  throughput: '1 units/h',
  route: 'S → A → D'
}

test('network-outage navigation and search open the built Storybook and catalog entries', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(
    '/storybook/iframe.html?id=start--find-a-feature&viewMode=story'
  )
  await page
    .getByRole('searchbox', { name: 'Search examples by task or feature' })
    .fill('network outage')
  const storyLink = page.getByRole('link', { name: title })
  await expect(storyLink).toHaveAttribute('href', './?path=/story/' + storyId)
  await storyLink.click()
  const story = page.frameLocator('#storybook-preview-iframe')
  await expect(story.getByRole('heading', { name: title })).toBeVisible()
  await expect(story.getByTestId('throughput')).toHaveText('7 units/h')

  await page.goto('/docs/concepts/graph-investigations.html')
  await page.getByRole('link', { name: 'React view', exact: true }).click()
  await expect(page).toHaveURL(
    /\/source\/apps\/storybook\/src\/recipes\/network-outage\.tsx\.html$/
  )
  const source = page.getByRole('region', {
    name: /^network-outage\.tsx source/
  })
  await expect(source.locator('code')).toContainText(
    'export function NetworkOutage'
  )

  await page.goto('/gallery/')
  const tile = page.locator('[data-example-id="vanilla-what-if"]')
  await expect(tile).toHaveCount(1)
  await tile.getByRole('link', { name: /^Open example:/ }).click()
  await expect(page).toHaveURL(/\/vanilla\/what-if\//)
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
  const introduction = page.locator('.outage-header')
  await expect(introduction).toContainText(
    'This demo sets the links, travel times and capacities.'
  )
  await expect(introduction).toContainText('GraphSpotlight draws the network')
  await expect(introduction).toContainText(
    'maximum flow to the selected destination'
  )
  await expectTarget(page, baseline)
  await page.getByRole('radio', { name: /Disable S → A/ }).check()
  await expectTarget(page, detour)
  await expect(
    page.getByRole('radio', { name: 'Target D Unreachable' })
  ).toBeVisible()
  await page.getByRole('button', { name: 'Reset scenario' }).click()
  await expectTarget(page, baseline)
  await expect(page.locator('#service-platform canvas').first()).toBeVisible()
  expect(errors).toEqual([])
})

test('network-outage pointer and keyboard controls preserve node positions and viewport', async ({
  page
}) => {
  await page.goto(storyPath)
  const canvas = graphCanvas(page)
  const initial = await readyView(page, canvas)
  const reset = page.getByRole('button', { name: 'Reset scenario' })
  const sourceOutage = page.getByRole('radio', { name: /Disable S → A/ })
  const targetOutage = page.getByRole('radio', { name: /Disable A → T/ })
  await expectTarget(page, baseline)
  await expect(
    page.getByText('Throughput is calculated for one destination at a time.', {
      exact: true
    })
  ).toBeVisible()

  await canvas.click({ position: screenPosition(initial, 'S', 'A') })
  await expect(sourceOutage).toBeChecked()
  await expectTarget(page, detour)
  await canvas.click({ position: screenPosition(initial, 'D', 'D') })
  await expectTarget(page, disconnected)
  await expect.poll(() => currentView(page)).toEqual(initial)

  await canvas.click({ position: screenPosition(initial, 'A', 'T') })
  await expect(targetOutage).toBeChecked()
  await expectTarget(page, connectedD)
  await expect.poll(() => currentView(page)).toEqual(initial)

  await reset.press('Enter')
  await expectTarget(page, baseline)
  await page
    .getByRole('radio', { name: /Baseline All six links active/ })
    .press('ArrowDown')
  await expect(sourceOutage).toBeChecked()
  await expectTarget(page, detour)
  await sourceOutage.press('ArrowDown')
  await expect(targetOutage).toBeChecked()
  await expectTarget(page, detour)
  await page
    .getByRole('radio', { name: 'Target T Reachable' })
    .press('ArrowRight')
  await expectTarget(page, connectedD)
  await page.getByText('Links in the model', { exact: true }).click()
  await expect(
    page.getByRole('row', { name: 'A → T 4 1 Disabled' })
  ).toBeVisible()
  await expect(
    page.getByRole('row', { name: 'S → A 6 1 Active' })
  ).toBeVisible()
  await expect.poll(() => currentView(page)).toEqual(initial)

  await reset.press('Enter')
  await expectTarget(page, baseline)
  await expect.poll(() => currentView(page)).toEqual(initial)
})

test.describe('network-outage at 320 CSS pixels', () => {
  test.use({
    viewport: { width: 320, height: 680 },
    hasTouch: true,
    // Firefox has no mobile mode.
    isMobile: ({ browserName }, use) => use(browserName !== 'firefox')
  })

  test('direct taps and native scrolling coexist', async ({
    page,
    context,
    browserName
  }) => {
    await page.goto(storyPath)
    const canvas = graphCanvas(page)
    const initial = await readyView(page, canvas)
    await canvas.tap({ position: screenPosition(initial, 'S', 'A') })
    await expectTarget(page, detour)
    await expect(
      page.getByRole('radio', { name: 'Target D Unreachable' })
    ).toBeVisible()
    await canvas.tap({ position: screenPosition(initial, 'A', 'T') })
    await expectTarget(page, detour)
    await expect(
      page.getByRole('radio', { name: 'Target D Reachable' })
    ).toBeVisible()
    await page.getByRole('button', { name: 'Reset scenario' }).tap()
    await expectTarget(page, baseline)
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBe(320)
    await expect.poll(() => currentView(page)).toEqual(initial)

    if (browserName !== 'chromium') return
    await canvas.scrollIntoViewIfNeeded()
    const box = (await canvas.boundingBox())!
    const position = screenPosition(initial, 'S', 'A')
    const x = box.x + position.x
    const y = box.y + position.y
    const scrollTop = () => page.evaluate(() => window.scrollY)
    const before = await scrollTop()
    const session = await context.newCDPSession(page)
    try {
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x, y }]
      })
      for (const offset of [25, 50, 75, 100]) {
        await session.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x, y: y - offset }]
        })
      }
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: []
      })
      await expect.poll(scrollTop).toBeGreaterThan(before + 30)
      await expectTarget(page, baseline)
    } finally {
      await session.detach()
    }
  })
})
