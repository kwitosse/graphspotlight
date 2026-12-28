import { expect, test } from '@playwright/test'

test('arranges, draws and selects with the slim component', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=slim-graph--use-slim-graph&viewMode=story'
  )
  const canvas = page
    .getByRole('group', { name: 'Service map' })
    .locator('canvas')
  const selected = page.getByLabel('Selected service')
  await expect(selected).toHaveText('None')
  await expect(async () => {
    await expect(canvas).toBeVisible({ timeout: 1000 })
    // The layout decides where nodes land, so find them by their blue fill.
    const nodes = await canvas.evaluate((element: HTMLCanvasElement) => {
      const { width, height } = element
      const pixels = element
        .getContext('2d')!
        .getImageData(0, 0, width, height).data
      const scale = width / element.getBoundingClientRect().width
      let top: { x: number; y: number } | undefined
      let bottom = 0
      let left = width
      let right = 0
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
          const at = (y * width + x) * 4
          if (
            pixels[at]! < 70 &&
            pixels[at + 1]! > 80 &&
            pixels[at + 1]! < 120 &&
            pixels[at + 2]! > 220 &&
            pixels[at + 3] === 255
          ) {
            top ??= { x: x / scale, y: y / scale }
            bottom = y / scale
            left = Math.min(left, x / scale)
            right = Math.max(right, x / scale)
          }
        }
      return { top, bottom, left, right }
    })
    expect(nodes.top).toBeDefined()
    // Nodes that are still stacked at the origin span only one node.
    expect(
      Math.max(nodes.bottom - nodes.top!.y, nodes.right - nodes.left)
    ).toBeGreaterThan(80)
    await canvas.click({ position: { x: nodes.top!.x, y: nodes.top!.y + 8 } })
    await expect(selected).toHaveText(/^(gateway|orders|payments)$/, {
      timeout: 1000
    })
  }).toPass({ timeout: 12_000 })
})
