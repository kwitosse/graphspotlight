import { expect, test } from '@playwright/test'
import {
  clipboardPermissions,
  readClipboard,
  recordClipboardWrites
} from '../e2e/support/clipboard.js'

const storyId = 'waterpipe-capacity--move-the-bottleneck'
const storyPath = '/storybook/iframe.html?id=' + storyId + '&viewMode=story'

test('waterpipe-capacity is discoverable from the guide and the catalog and is copyable', async ({
  context,
  page,
  browserName
}) => {
  await page.goto('/docs/concepts/custom-canvas-visuals.html')
  await page
    .getByRole('link', { name: 'live Waterpipe capacity story' })
    .click()
  await expect(page).toHaveURL(
    new RegExp('/storybook/\\?path=/story/' + storyId)
  )
  const story = page.frameLocator('#storybook-preview-iframe')
  const title = 'Find the capacity bottleneck'
  await expect(story.getByRole('heading', { name: title })).toBeVisible()

  await page.goto(
    '/storybook/iframe.html?id=start--find-a-feature&viewMode=story'
  )
  await page
    .getByRole('searchbox', { name: 'Search examples by task or feature' })
    .fill('waterpipe bottleneck')
  await expect(page.getByRole('link', { name: title })).toHaveAttribute(
    'href',
    './?path=/story/' + storyId
  )

  await context.grantPermissions(clipboardPermissions(browserName))
  await recordClipboardWrites(context)
  await page.goto(storyPath)
  await page.getByText('Copyable example', { exact: true }).click()
  await page.getByRole('button', { name: 'Copy code' }).click()
  await expect(page.getByText('Copied.', { exact: true })).toBeVisible()
  const copied = await readClipboard(page, browserName)
  expect(copied).toContain('export function WaterpipeCapacity()')
  expect(copied).toContain('maximumFlow(snapshot')
  expect(copied).toContain('createWaterpipeEdgeVisual')
})

test('waterpipe-capacity recomputes and repaints with keyboard input and resets', async ({
  page
}) => {
  await page.goto(storyPath)
  const slider = page.getByRole('slider', { name: 'Capacity for S→A' })
  const link = page.getByRole('combobox', { name: 'Link', exact: true })
  const status = page.getByRole('status').filter({ hasText: 'Maximum flow' })
  const canvas = page
    .getByRole('group', { name: 'Directed capacity network from S to T' })
    .locator('canvas')
    .first()
  const paint = () =>
    canvas.evaluate((surface: HTMLCanvasElement) => surface.toDataURL())
  const nodePixels = () =>
    canvas.evaluate((surface: HTMLCanvasElement) => {
      const context = surface.getContext('2d')!
      const { data } = context.getImageData(0, 0, surface.width, surface.height)
      const positions: number[] = []
      for (let pixel = 0; pixel < data.length; pixel += 4) {
        // The node bodies' theme fill (#233c50) is unique in this scene.
        if (
          data[pixel] === 35 &&
          data[pixel + 1] === 60 &&
          data[pixel + 2] === 80 &&
          data[pixel + 3] === 255
        ) {
          positions.push(pixel)
        }
      }
      return positions
    })
  const reset = page.getByRole('button', { name: 'Reset capacities' })

  await expect(status).toContainText('Maximum flow from S to T is 7 units')
  await expect(status).toContainText('Minimum cut A→T, B→T (7 units)')
  await expect(slider).toHaveValue('6')
  await expect(canvas).toBeVisible()
  await expect.poll(async () => (await nodePixels()).length).toBeGreaterThan(0)
  const initialNodes = await nodePixels()
  const initial = await paint()

  const direction = page.getByRole('checkbox', { name: 'Show flow direction' })
  await direction.check()
  await expect.poll(paint).not.toBe(initial)
  await direction.uncheck()
  await expect.poll(paint).toBe(initial)

  await link.focus()
  await page.keyboard.press('Tab')
  await expect(slider).toBeFocused()
  for (let step = 0; step < 4; step++) await page.keyboard.press('ArrowLeft')
  await expect(slider).toHaveValue('2')
  await expect(status).toContainText('Maximum flow from S to T is 5 units')
  await expect(status).toContainText('Minimum cut S→A, B→T (5 units)')
  await expect(page.getByRole('row', { name: 'S→A 2 2 Yes' })).toBeVisible()
  await expect(page.getByRole('row', { name: 'A→T 2 4 No' })).toBeVisible()
  await expect.poll(paint).not.toBe(initial)
  expect(await nodePixels()).toEqual(initialNodes)

  // Pick the middle of the vertical A→B pipe in the actual Canvas.
  const bounds = (await canvas.boundingBox())!
  await canvas.click({
    position: { x: bounds.width / 2, y: bounds.height / 2 }
  })
  const otherSlider = page.getByRole('slider', { name: 'Capacity for A→B' })
  await expect(otherSlider).toHaveValue('2')
  await otherSlider.press('ArrowRight')
  await expect(page.getByRole('row', { name: 'A→B 0 3 No' })).toBeVisible()

  await page.keyboard.press('Tab')
  await expect(reset).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(slider).toHaveValue('6')
  await expect(status).toContainText('Minimum cut A→T, B→T (7 units)')
  await expect(page.getByRole('row', { name: 'A→B 0 2 No' })).toBeVisible()
  await expect.poll(paint).toBe(initial)
})

test.describe('touch at 320 CSS pixels', () => {
  test.use({
    viewport: { width: 320, height: 680 },
    hasTouch: true,
    // Firefox has no mobile mode.
    isMobile: ({ browserName }, use) => use(browserName !== 'firefox')
  })

  test('waterpipe-capacity supports direct taps and native scrolling at 320 CSS pixels', async ({
    page,
    context,
    browserName
  }) => {
    await page.goto(storyPath)
    const slider = page.getByRole('slider', { name: 'Capacity for S→A' })
    const status = page.getByRole('status').filter({ hasText: 'Maximum flow' })
    await expect(slider).toHaveValue('6')
    const bounds = (await slider.boundingBox())!
    await slider.tap({ position: { x: 4, y: bounds.height / 2 } })
    await expect(slider).toHaveValue('0')
    await expect(status).toContainText('Maximum flow from S to T is 3 units')
    await expect(status).toContainText('Minimum cut S→A, B→T (3 units)')
    await expect(page.getByRole('row', { name: 'S→A 0 0 Yes' })).toBeVisible()
    const canvas = page
      .getByRole('group', { name: 'Directed capacity network from S to T' })
      .locator('canvas')
    const center = (await canvas.boundingBox())!
    await canvas.tap({
      position: { x: center.width / 2, y: center.height / 2 }
    })
    await expect(
      page.getByRole('combobox', { name: 'Link', exact: true })
    ).toHaveValue('ab')
    await expect(
      page.getByRole('slider', { name: 'Capacity for A→B' })
    ).toHaveValue('2')

    await page.getByRole('button', { name: 'Reset capacities' }).tap()
    await expect(slider).toHaveValue('6')
    await expect(status).toContainText('Minimum cut A→T, B→T (7 units)')
    await expect(
      page.getByRole('table', { name: 'Flow and capacity by link' })
    ).toBeVisible()
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBe(320)

    // Real touches need the Chromium DevTools protocol.
    if (browserName !== 'chromium') return
    // A real one-finger swipe starting on A→B must scroll the page without
    // selecting the pipe. The browser can cancel the SDK's pending tap.
    await canvas.scrollIntoViewIfNeeded()
    const box = (await canvas.boundingBox())!
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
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
      await expect(slider).toHaveValue('6')
    } finally {
      await session.detach()
    }
  })
})
