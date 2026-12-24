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

test('the other built-in shapes fill and pick their own outline', async ({
  page
}) => {
  await page.goto('/vanilla/node-shapes/')
  const canvas = page.locator('#graph canvas')
  await expect(canvas).toBeVisible()
  const box = (await canvas.boundingBox())!
  // Each `outside` point lies within the bounding box but not in the shape.
  const cases = [
    { name: 'ellipse', x: -110, y: -135, outside: { x: 32, y: 17 } },
    { name: 'pill', x: 0, y: -135, outside: { x: 36, y: 20 } },
    { name: 'triangle', x: 110, y: -135, outside: { x: 20, y: -18 } },
    { name: 'pentagon', x: -110, y: 130, outside: { x: 22, y: -22 } },
    { name: 'hexagon', x: 0, y: 130, outside: { x: 25, y: 20 } },
    { name: 'octagon', x: 110, y: 130, outside: { x: 25, y: 25 } }
  ]
  for (const { name, x, y, outside } of cases) {
    const center = { x: box.width / 2 + x, y: box.height / 2 + y }
    await canvas.click({ position: center })
    await expect(page.locator('#picked')).toHaveText(`Node: ${name}`)
    await canvas.click({
      position: { x: center.x + outside.x, y: center.y + outside.y }
    })
    await expect(page.locator('#picked')).toHaveText('Canvas')
  }
})
