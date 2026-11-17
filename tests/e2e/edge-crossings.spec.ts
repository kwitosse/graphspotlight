import { expect, test } from '@playwright/test'

test.use({ deviceScaleFactor: 2 })

test('crossing jumps preserve translucent owner paint and detached vector/bitmap geometry', async ({
  page
}) => {
  await page.goto('/vanilla/image-export/')
  await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')
  await page
    .getByRole('button', { name: 'Show crossing jumps', exact: true })
    .click()
  await expect(page.locator('#crossing-status')).toContainText(
    '1 crossing jump; complete'
  )
  const result = await page.locator('#graph canvas').evaluate((element) => {
    const canvas = element as HTMLCanvasElement
    const report = JSON.parse(
      (document.querySelector('#crossing-status') as HTMLElement).dataset
        .report!
    )
    const bridge = report.bridges[0]
    const ratio = canvas.width / canvas.getBoundingClientRect().width
    const context = canvas.getContext('2d')!
    const read = (x: number, y: number) => {
      const data = context.getImageData(
        Math.round(x * ratio) - 1,
        Math.round(y * ratio) - 1,
        3,
        3
      ).data
      let red = 255
      for (let index = 0; index < data.length; index += 4)
        red = Math.min(red, data[index])
      return red
    }
    // The lower diagonal also intersects the raised semicircle. Its opaque
    // backing prevents the two half-transparent strokes from compounding.
    const length = Math.hypot(320, 200)
    const dx = -320 / length,
      dy = -200 / length
    return {
      center: read(bridge.position.x, bridge.position.y),
      underpass: read(
        bridge.center.x + dx * bridge.radius,
        bridge.center.y + dy * bridge.radius
      ),
      outside: read(bridge.position.x - dx * 45, bridge.position.y - dy * 45),
      bridge
    }
  })
  for (const red of [result.center, result.underpass, result.outside]) {
    expect(red).toBeGreaterThanOrEqual(140)
    expect(red).toBeLessThanOrEqual(170)
  }
  const canvas = page.locator('#graph canvas')
  const box = (await canvas.boundingBox())!
  const angle = (result.bridge.startAngle + result.bridge.endAngle) / 2
  await page.mouse.click(
    box.x + result.bridge.center.x + Math.cos(angle) * result.bridge.radius,
    box.y + result.bridge.center.y + Math.sin(angle) * result.bridge.radius
  )
  await expect(page.locator('#edge-style-status')).toHaveAttribute(
    'data-edge-id',
    'layout-render'
  )
  await page
    .getByRole('button', { name: 'Export standalone SVG', exact: true })
    .click()
  const vector = await page.locator('#export-status').evaluate((element) => {
    const output = element as HTMLOutputElement
    return {
      metadata: JSON.parse(output.dataset.metadata!),
      svg: output.dataset.svg!
    }
  })
  expect(vector.metadata.edgeCrossings.bridges).toHaveLength(1)
  expect(vector.svg).toContain('stroke-width="6"')
  expect(vector.svg).not.toMatch(/NaN|Infinity/)
  await page
    .getByRole('button', { name: 'Export whole graph 3×', exact: true })
    .click()
  const bitmap = await page
    .locator('#export-status')
    .evaluate(async (element) => {
      const output = element as HTMLOutputElement
      const image = new Image()
      image.src = output.dataset.imageUrl!
      await image.decode()
      return {
        metadata: JSON.parse(output.dataset.metadata!),
        width: image.naturalWidth
      }
    })
  expect(bitmap.metadata.edgeCrossings.bridges).toHaveLength(1)
  expect(bitmap.width).toBe(bitmap.metadata.width)
})
