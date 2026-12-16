import { expect, test } from '@playwright/test'

test('shape fills and pointer picking agree in the browser', async ({
  page
}) => {
  await page.goto('/vanilla/node-shapes/')
  const canvas = page.locator('#graph canvas')
  await expect(canvas).toBeVisible()
  const box = (await canvas.boundingBox())!
  const center = { x: box.width / 2, y: box.height / 2 }
  const cases = [
    { name: 'circle', index: 0, dx: 24, dy: 24, hit: false },
    { name: 'square', index: 1, dx: 24, dy: 24, hit: true },
    { name: 'diamond', index: 2, dx: 17, dy: 17, hit: false },
    { name: 'rounded-rect', index: 3, dx: 27, dy: 27, hit: false }
  ]
  for (const candidate of cases) {
    const x = center.x + (candidate.index - 1.5) * 110
    const y = center.y
    await canvas.click({ position: { x, y } })
    await expect(page.locator('#picked')).toHaveText(`Node: ${candidate.name}`)
    await canvas.click({
      position: { x: x + candidate.dx, y: y + candidate.dy }
    })
    await expect(page.locator('#picked')).toHaveText(
      candidate.hit ? `Node: ${candidate.name}` : 'Canvas'
    )
    const background = await canvas.evaluate(
      (element, point) => {
        const canvas = element as HTMLCanvasElement
        const ratio = canvas.width / canvas.clientWidth
        const pixel = canvas
          .getContext('2d')!
          .getImageData(point.x * ratio, point.y * ratio, 1, 1).data
        return pixel[0] === 248 && pixel[1] === 250 && pixel[2] === 255
      },
      { x: x + candidate.dx, y: y + candidate.dy }
    )
    expect(background).toBe(!candidate.hit)
  }
})
