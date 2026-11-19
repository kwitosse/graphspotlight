import { expect, test } from '@playwright/test'

for (const flavor of ['vanilla', 'react']) {
  for (const width of [1440, 390, 320]) {
    test(`${flavor} first-graph preview exposes its controls and full Canvas at ${String(width)}px`, async ({
      page
    }) => {
      await page.setViewportSize({ width, height: width === 1440 ? 1000 : 844 })
      await page.goto(`/docs/getting-started/${flavor}.html`)
      const preview = page.locator('.tutorial-preview iframe')
      await expect(preview).toHaveCount(1)
      const canvas = preview.contentFrame().locator('canvas')
      await expect(canvas).toHaveCount(1)
      await expect(canvas).toBeVisible()
      const geometry = await canvas.evaluate((element) => {
        const bounds = element.getBoundingClientRect()
        return {
          canvas: {
            top: bounds.top,
            bottom: bounds.bottom,
            height: bounds.height
          },
          viewport: { width: window.innerWidth, height: window.innerHeight },
          scrollY: window.scrollY,
          scrollWidth: document.documentElement.scrollWidth,
          controls: [...document.querySelectorAll('textarea, select, button')]
            .filter((control) => control.getClientRects().length > 0)
            .map((control) => {
              const rect = control.getBoundingClientRect()
              return {
                top: rect.top,
                bottom: rect.bottom,
                left: rect.left,
                right: rect.right
              }
            })
        }
      })
      expect(geometry.scrollY).toBe(0)
      expect(geometry.canvas.height).toBeGreaterThan(0)
      expect(geometry.canvas.top).toBeGreaterThanOrEqual(0)
      expect(geometry.canvas.bottom).toBeLessThanOrEqual(
        geometry.viewport.height
      )
      expect(geometry.controls.length).toBeGreaterThan(0)
      for (const control of geometry.controls) {
        expect(control.top).toBeGreaterThanOrEqual(0)
        expect(control.bottom).toBeLessThanOrEqual(geometry.viewport.height)
        expect(control.left).toBeGreaterThanOrEqual(0)
        expect(control.right).toBeLessThanOrEqual(geometry.viewport.width)
      }
      expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.viewport.width)
    })

    test(`${flavor} first-graph exercise adds Payments in the live preview at ${width}px`, async ({
      browser,
      baseURL
    }, testInfo) => {
      const touch = width < 500
      const context = await browser.newContext({
        baseURL,
        viewport: { width, height: touch ? 844 : 1000 },
        hasTouch: touch,
        isMobile: touch,
        permissions: ['clipboard-read', 'clipboard-write']
      })
      try {
        const page = await context.newPage()
        await page.goto(`/docs/getting-started/${flavor}.html`)
        const preview = page.locator('.tutorial-preview iframe')
        const task = page
          .locator('.vp-doc p')
          .filter({ hasText: 'Add Payments to the JSON' })
        await expect(task).toContainText('Orders → Payments')
        const taskBox = (await task.boundingBox())!
        expect(taskBox.y + taskBox.height).toBeLessThan(
          (await preview.boundingBox())!.y
        )

        const frame = preview.contentFrame()
        const canvas = frame.locator('canvas')
        const status = frame.locator('#status')
        await expect(status).toContainText('Loaded 3 services')
        const graphPixels = () =>
          canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
        const original = await graphPixels()

        const hint = page.locator('details').filter({ hasText: 'Get a hint' })
        const solution = page
          .locator('details')
          .filter({ hasText: 'See the complete JSON solution' })
        await expect(hint).not.toHaveAttribute('open')
        await expect(solution).not.toHaveAttribute('open')
        await hint.locator('summary').press('Enter')
        await expect(hint).toHaveAttribute('open', '')
        await expect(hint).toContainText('Keep the existing records.')
        await expect(solution).not.toHaveAttribute('open')
        const summary = solution.locator('summary')
        if (touch) await summary.tap()
        else await summary.click()
        await expect(solution).toHaveAttribute('open', '')
        const code = await solution.locator('code').innerText()
        expect(JSON.parse(code).dependencies).toContainEqual({
          from: 'orders',
          to: 'payments'
        })
        const copy = solution.locator('button.copy')
        if (touch) await copy.tap()
        else await copy.click()
        await expect
          .poll(() => page.evaluate(() => navigator.clipboard.readText()))
          .toBe(code)

        await frame.getByLabel('Your service records (JSON)').fill(code)
        const load = frame.getByRole('button', { name: 'Load records' })
        if (touch) await load.tap()
        else await load.click()
        await expect(status).toContainText('Loaded 4 services')
        await expect.poll(graphPixels).not.toBe(original)
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth)
        ).toBeLessThanOrEqual(width)
        await canvas.screenshot({ path: testInfo.outputPath('payments.png') })
      } finally {
        await context.close()
      }
    })
  }
}
