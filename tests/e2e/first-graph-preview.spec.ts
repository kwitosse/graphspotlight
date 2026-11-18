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
  }
}
