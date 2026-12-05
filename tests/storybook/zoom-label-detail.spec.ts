import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

for (const ratio of [1, 2]) {
  test.describe(`zoom labels at DPR ${ratio}`, () => {
    test.use({ deviceScaleFactor: ratio })

    test('loads icons once, preserves focus through the dead band and exports the visible names', async ({
      page
    }) => {
      let routerRequests = 0
      let queueRequests = 0
      let releaseIcon!: () => void
      const delayed = new Promise<void>((resolve) => {
        releaseIcon = resolve
      })
      await page.route('**/zoom-label-icons/router.svg', async (route) => {
        routerRequests += 1
        await delayed
        await route.continue()
      })
      await page.route('**/zoom-label-icons/queue.svg', async (route) => {
        queueRequests += 1
        await route.fulfill({ status: 404 })
      })
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      try {
        await page.setViewportSize({ width: 390, height: 800 })
        await page.goto(
          '/storybook/iframe.html?id=zoom-label-detail--inspect-labels-and-icons'
        )
        const graph = page.getByRole('region', { name: 'Service graph' })
        const canvas = graph.locator('canvas')
        const zoom = page.getByRole('slider', { name: 'Graph zoom' })
        const mode = page.getByLabel('Label detail', { exact: true })
        const orders = page.getByRole('button', {
          name: 'Orders API',
          exact: true
        })
        const capture = page.getByRole('button', { name: 'Preview SVG export' })
        const summary = page.getByRole('status', { name: 'SVG export summary' })

        await expect(canvas).toBeVisible()
        await expect
          .poll(() =>
            canvas.evaluate(
              (element: HTMLCanvasElement) =>
                element.width / element.clientWidth
            )
          )
          .toBeCloseTo(ratio, 1)
        await orders.focus()
        await expect(orders).toBeFocused()
        await expect(orders).toHaveAttribute('data-graph-focus', 'true')
        await page.keyboard.press('Enter')
        await expect(orders).toHaveAttribute('aria-pressed', 'true')
        await expect(orders).toHaveAttribute('data-graph-focus', 'true')
        await zoom.fill('0.95')
        await expect(mode).toHaveText('Short names')
        await capture.click()
        await expect(summary).toHaveText(
          /^Labels: (API, Queue|Queue, API)\. Custom icons omitted: 0\.$/
        )
        expect([routerRequests, queueRequests]).toEqual([0, 0])

        await zoom.focus()
        await zoom.fill('1.12')
        await expect(mode).toHaveText('Full names')
        await expect(page.getByText('Loading server router icon')).toBeVisible()
        await expect(
          page.getByText('Queue device icon unavailable. Placeholder shown.')
        ).toBeVisible()
        await expect.poll(() => routerRequests).toBe(1)
        await zoom.fill('0.95')
        await expect(mode).toHaveText('Full names')
        await expect(zoom).toBeFocused()
        await expect(orders).toHaveAttribute('data-graph-focus', 'true')
        await expect(orders).toHaveAttribute('aria-pressed', 'true')

        const pixels = () =>
          canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
        await page.evaluate(
          () =>
            new Promise<void>((resolve) =>
              requestAnimationFrame(() =>
                requestAnimationFrame(() => resolve())
              )
            )
        )
        const pendingPaint = await pixels()
        releaseIcon()
        await expect(page.getByText('Server router icon loaded')).toBeVisible()
        await expect.poll(pixels).not.toBe(pendingPaint)
        await capture.click()
        await expect(summary).toHaveText(
          /^Labels: (Orders API, Order queue|Order queue, Orders API)\. Custom icons omitted: 2\.$/
        )
        const downloadPromise = page.waitForEvent('download')
        await page.getByRole('link', { name: 'Download SVG' }).click()
        const download = await downloadPromise
        expect(download.suggestedFilename()).toBe('service-labels.svg')
        const markup = await readFile((await download.path())!, 'utf8')
        expect(markup).toContain('Orders API')
        expect(markup).toContain('Order queue')

        await zoom.fill('0.87')
        await expect(mode).toHaveText('Short names')
        await zoom.fill('0.95')
        await expect(mode).toHaveText('Short names')
        await zoom.fill('1.12')
        await expect(mode).toHaveText('Full names')
        await expect(page.getByText('Server router icon loaded')).toBeVisible()
        await expect(
          page.getByText('Queue device icon unavailable. Placeholder shown.')
        ).toBeVisible()
        await expect(orders).toHaveAttribute('aria-pressed', 'true')
        await expect(orders).toHaveAttribute('data-graph-focus', 'true')
        expect([routerRequests, queueRequests]).toEqual([1, 1])
        await page.getByText('Copyable example', { exact: true }).click()
        await expect(page.locator('details pre code')).toContainText(
          'resolveDisplayDetail'
        )
        await expect(page.locator('details pre code')).toContainText(
          '@graphspotlight/renderer'
        )
        expect(errors).toEqual([])
      } finally {
        releaseIcon()
      }
    })
  })
}
