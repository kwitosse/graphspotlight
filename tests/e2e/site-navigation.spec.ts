import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

const manifest = JSON.parse(
  readFileSync(new URL('../../examples/manifest.json', import.meta.url), 'utf8')
) as { examples: { id: string; previewPath: string; guidePath?: string }[] }

test.describe('complete site navigation', () => {
  test('root opens the gallery and API documentation is navigable', async ({
    page
  }) => {
    await page.goto('/')
    await expect(page).toHaveURL(/\/gallery\/$/)
    await page.getByRole('link', { name: 'API', exact: true }).click()
    await expect(page).toHaveURL(/\/docs\/api\/reference\/index.html$/)
    await expect(page.locator('body')).toContainText('@graphora/engine')
  })

  test('keeps the hero heading intact beside the rendered graph', async ({
    page
  }) => {
    for (const width of [320, 390, 768, 981, 1280, 1440]) {
      await page.setViewportSize({ width, height: 1000 })
      await page.goto('/gallery/')
      await expect(
        page.locator('#hero-graph[data-ready="true"] canvas')
      ).toBeVisible()
      const word = await page
        .locator('#hero-title span')
        .evaluate(async (word) => {
          await document.fonts.ready
          const bounds = word.getBoundingClientRect()
          const heading = word.parentElement!.getBoundingClientRect()
          return {
            lines: word.getClientRects().length,
            overflow: Math.max(
              heading.left - bounds.left,
              bounds.right - heading.right
            )
          }
        })
      expect(word.lines, `dependency. at ${width}px`).toBe(1)
      expect(word.overflow, `hero overflow at ${width}px`).toBeLessThanOrEqual(
        0
      )
    }
  })

  for (const example of manifest.examples) {
    test(`gallery opens ${example.id}`, async ({ page }) => {
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.goto('/gallery/')
      await page
        .locator(`[data-example-id="${example.id}"]`)
        .getByRole('link', { name: /^Open example:/ })
        .click()
      await expect(page).toHaveURL(
        new RegExp(example.previewPath.slice(2).replaceAll('.', '\\.'))
      )
      const canvases = page.locator(
        'canvas[data-graphora-renderer="canvas-2d"]'
      )
      await expect(canvases.first()).toBeVisible()
      for (const canvas of await canvases.all()) {
        await expect(canvas).toBeVisible()
        await expect
          .poll(async () =>
            canvas.evaluate((element: HTMLCanvasElement) => {
              const context = element.getContext('2d')
              if (!context || !element.width || !element.height) return false
              const pixels = context.getImageData(
                0,
                0,
                element.width,
                element.height
              ).data
              for (let index = 0; index < pixels.length; index += 4) {
                if (
                  pixels[index] !== pixels[0] ||
                  pixels[index + 1] !== pixels[1] ||
                  pixels[index + 2] !== pixels[2]
                )
                  return true
              }
              return false
            })
          )
          .toBe(true)
      }
      await expect(
        page
          .getByRole('navigation', { name: 'Example documentation' })
          .getByRole('link', { name: 'Read the guide' })
      ).toHaveAttribute('href', example.guidePath ?? '/docs/examples/')
      expect(errors).toEqual([])
    })
  }
})
