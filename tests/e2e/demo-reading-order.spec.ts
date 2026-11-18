import { readFileSync } from 'node:fs'
import { expect, test, type Locator } from '@playwright/test'

const manifest = JSON.parse(
  readFileSync(new URL('../../examples/manifest.json', import.meta.url), 'utf8')
) as {
  examples: {
    id: string
    previewPath: string
    prompt: string
    sourcePath: string
    guidePath?: string
  }[]
}

for (const example of manifest.examples) {
  test(`${example.id} introduces the graph and fits a narrow touch viewport`, async ({
    browser,
    baseURL
  }) => {
    const context = await browser.newContext({
      baseURL,
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      reducedMotion: 'reduce'
    })
    try {
      const page = await context.newPage()
      await page.goto(
        new URL(example.previewPath, new URL('/gallery/', baseURL)).pathname
      )
      const intro = page.locator('.example-introduction')
      await expect(intro).toContainText(example.prompt)
      await expect(
        intro.getByRole('link', { name: 'View source' })
      ).toHaveAttribute('href', `/source/${example.sourcePath}`)
      await expect(
        intro.getByRole('link', { name: 'Read the guide' })
      ).toHaveAttribute('href', example.guidePath ?? '/docs/examples/')
      const canvas = page
        .locator('canvas[data-graphora-renderer="canvas-2d"]')
        .first()
      await expect(canvas).toBeVisible()

      for (const width of [390, 320, 1440, 390]) {
        await page.setViewportSize({ width, height: 844 })
        await expect
          .poll(async () => {
            const graph = await canvas.boundingBox()
            const documentWidth = await page.evaluate(
              () => document.documentElement.scrollWidth
            )
            return Boolean(
              graph &&
              graph.x >= -1 &&
              graph.x + graph.width <= width + 1 &&
              graph.width >= Math.min(width - 75, 280) &&
              graph.y < 650 &&
              documentWidth <= width + 1
            )
          })
          .toBe(true)
      }
    } finally {
      await context.close()
    }
  })
}

test('tap the Backend group and keep all services inside the resized scene', async ({
  browser,
  baseURL
}) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true
  })
  try {
    const page = await context.newPage()
    await page.goto('/vanilla/expand-collapse/')
    const surface = page.locator('#graph')
    const canvas = surface.locator('canvas')
    await expect(canvas).toBeVisible()
    await expect(surface).toHaveAttribute('data-screen', /group:backend/)
    const initial = await screenPositions(surface)
    const backend = initial['group:backend']!
    await canvas.tap({ position: backend })
    await expect(page.locator('#status')).toContainText(
      'Backend shows Gateway, Jobs and Cache'
    )
    await expect(page.getByRole('button', { name: 'Backend' })).toHaveAttribute(
      'aria-expanded',
      'true'
    )

    const expanded = await screenPositions(surface)
    expect(expanded).toHaveProperty('gateway')
    expect(expanded).toHaveProperty('jobs')
    expect(expanded).toHaveProperty('cache')
    expect(expanded['docs']).toEqual(initial['docs'])

    await page.setViewportSize({ width: 320, height: 800 })
    await expect
      .poll(async () => {
        const positions = await screenPositions(surface)
        const box = (await canvas.boundingBox())!
        return Object.values(positions).every(
          ({ x, y }) =>
            x >= 24 && x <= box.width - 24 && y >= 24 && y <= box.height - 24
        )
      })
      .toBe(true)
    await page.getByRole('button', { name: 'Backend' }).press('Enter')
    await expect(page.locator('#status')).toContainText('Backend is collapsed')
  } finally {
    await context.close()
  }
})

function screenPositions(
  surface: Locator
): Promise<Record<string, { x: number; y: number }>> {
  return surface.evaluate((node) => JSON.parse(node.dataset.screen ?? '{}'))
}
