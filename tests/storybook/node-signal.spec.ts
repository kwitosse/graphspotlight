import { expect, test, type Locator } from '@playwright/test'

const story =
  '/storybook/iframe.html?id=node-signal--acknowledge-message&viewMode=story'

async function nodePoint(canvas: Locator, x: number, y: number) {
  const box = (await canvas.boundingBox())!
  return { x: box.x + box.width / 2 + x, y: box.y + box.height / 2 + y }
}

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(colorScheme + ' graph', () => {
    test.use({ colorScheme })
    test('node-signal follows the target without owning hover, selection, or exports', async ({
      page
    }) => {
      await page.goto(story)
      const graph = page.getByRole('region', { name: 'Acknowledgement graph' })
      const canvas = graph.locator('canvas')
      const details = page.getByLabel('Graph interaction')
      const event = page.getByRole('status', { name: 'Acknowledgement' })
      const signal = graph.locator('[data-node-signal]')
      const gateway = await nodePoint(canvas, -24, -14)
      const queue = await nodePoint(canvas, 25, 1)
      await expect(signal).toHaveCount(0)
      await page.mouse.click(queue.x, queue.y)
      await expect(details).toContainText('Selected: queue')
      await page.mouse.move(gateway.x, gateway.y)
      await expect(details).toContainText('Hover: gateway')
      await expect(details).toContainText('Selected: queue')

      const receive = page.getByRole('button', {
        name: 'Receive acknowledgement'
      })
      await receive.focus()
      await page.keyboard.press('Enter')
      await expect(event).toContainText(
        'Gateway acknowledged the synthetic message.'
      )
      await expect(signal).toBeVisible()
      await expect(signal).toHaveCSS('border-top-style', 'dashed')
      await expect(signal).toHaveCSS('border-top-color', 'rgb(255, 255, 255)')
      const shadow = await signal.evaluate(
        (element) => getComputedStyle(element).boxShadow
      )
      expect(shadow).toContain('rgb(17, 24, 39)')
      await expect(signal).toHaveCSS('pointer-events', 'none')
      await expect(details).toContainText('Hover: gateway')
      await expect(details).toContainText('Selected: queue')

      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
          )
      )
      const activeFrames = await graph.getAttribute('data-frames')
      // The HTML accent can animate without redrawing the graph.
      await page.waitForTimeout(140)
      await expect(graph).toHaveAttribute('data-frames', activeFrames!)

      await page.mouse.click(gateway.x, gateway.y)
      await expect(details).toContainText('Selected: gateway')
      const inspect = page.getByRole('button', { name: 'Inspect PNG and SVG' })
      await inspect.focus()
      await page.keyboard.press('Enter')
      await expect(
        page.getByRole('status', { name: 'Last export check' })
      ).toContainText('PNG and SVG omitted the active HTML contour')
      await expect(event).toContainText('Contour expired.')
      await expect(signal).toHaveCount(0)
      await expect(receive).toBeDisabled()
      await expect(details).toContainText('Selected: gateway')
      const frames = await graph.getAttribute('data-frames')
      // Observe an idle interval after the expiry frame.
      await page.waitForTimeout(180)
      await expect(graph).toHaveAttribute('data-frames', frames!)
    })
  })
}

test('uses a static contour at narrow width and cancels it during zoom', async ({
  page
}) => {
  await page.setViewportSize({ width: 320, height: 760 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(story)
  const graph = page.getByRole('region', { name: 'Acknowledgement graph' })
  const signal = graph.locator('[data-node-signal]')
  const event = page.getByRole('status', { name: 'Acknowledgement' })
  await page
    .getByRole('button', { name: 'Receive acknowledgement' })
    .press('Enter')
  await expect(event).toContainText('Static.')
  await expect(signal).toBeVisible()
  expect(
    await signal.evaluate(
      (element) => element.getAnimations({ subtree: true }).length
    )
  ).toBe(0)
  const before = (await signal.boundingBox())!
  await page.getByRole('button', { name: 'Zoom 1.25×' }).press('Enter')
  await expect
    .poll(async () => (await signal.boundingBox())!.width)
    .toBeGreaterThan(before.width)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320
  )
  await page.getByRole('button', { name: 'Cancel contour' }).press('Enter')
  await expect(event).toContainText('Contour cancelled.')
  await expect(signal).toHaveCount(0)
  await page.getByRole('button', { name: 'Inspect PNG and SVG' }).press('Enter')
  await expect(
    page.getByRole('status', { name: 'Last export check' })
  ).toContainText('no active contour')
})

test('disposes the active contour and leaves no scheduled expiry update', async ({
  page
}) => {
  await page.clock.install()
  await page.goto(story)
  const graph = page.getByRole('region', { name: 'Acknowledgement graph' })
  const event = page.getByRole('status', { name: 'Acknowledgement' })
  await page
    .getByRole('button', { name: 'Receive acknowledgement' })
    .press('Enter')
  await expect(graph.locator('[data-node-signal]')).toBeVisible()
  await page.getByRole('button', { name: 'Dispose graph' }).press('Enter')
  await expect(event).toHaveText('Graph disposed. Contour removed.')
  await expect(graph.locator('canvas, [data-node-signal]')).toHaveCount(0)
  const frames = await graph.getAttribute('data-frames')
  await page.clock.fastForward(2500)
  await expect(event).toHaveText('Graph disposed. Contour removed.')
  await expect(graph).toHaveAttribute('data-frames', frames!)
})
