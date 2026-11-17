import { expect, test } from '@playwright/test'

test('explicit virtual relationship keeps source edges and exposes picked evidence in PNG and SVG', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/exploration/')
  await page.locator('#projection').click()
  await expect(page.locator('#projection')).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await expect
    .poll(
      async () =>
        JSON.parse(
          (await page.locator('#graph').getAttribute('data-projection')) ?? '{}'
        ).proofs?.length
    )
    .toBe(1)
  const evidence = await page
    .locator('#graph')
    .evaluate((element) =>
      JSON.parse((element as HTMLElement).dataset.projection!)
    )
  expect(evidence.sourceNodes).toBe(3)
  expect(evidence.sourceEdges).toBe(2)
  expect(evidence.visibleEdges).toHaveLength(1)
  expect(evidence.proofs[0]).toMatchObject({
    kind: 'projection',
    witness: { nodeKeys: ['docs', 'web', 'api'], edgeKeys: ['links', 'calls'] }
  })
  expect(evidence.report.complete).toBe(true)
  const box = (await page.locator('#graph').boundingBox())!
  const point = JSON.parse(
    (await page.locator('#graph').getAttribute('data-sample-point'))!
  )
  await page.mouse.click(box.x + point.x, box.y + point.y)
  await expect(page.locator('#projection-status')).toHaveAttribute(
    'data-picked',
    evidence.visibleEdges[0]
  )
  await expect(page.locator('#projection-status')).toContainText(
    'docs → web → api'
  )
  await page.locator('#projection-select').click()
  await expect
    .poll(
      async () =>
        JSON.parse(
          (await page.locator('#graph').getAttribute('data-projection'))!
        ).selectedEdges
    )
    .toEqual(evidence.visibleEdges)
  await page.locator('#projection-export').click()
  await expect(page.locator('#projection-proof')).toHaveAttribute(
    'data-camera-unchanged',
    'true'
  )
  expect(
    await page.locator('#projection-proof').getAttribute('data-svg')
  ).toContain('Indirect (2 hops)')
  for (const selector of ['#projection-png', '#projection-svg']) {
    const decoded = await page
      .locator(selector)
      .evaluate(async (element, point) => {
        const image = element as HTMLImageElement
        await image.decode()
        const canvas = document.createElement('canvas')
        canvas.width = image.naturalWidth
        canvas.height = image.naturalHeight
        const context = canvas.getContext('2d')!
        context.drawImage(image, 0, 0)
        const graph = document.querySelector('#graph') as HTMLElement,
          ratio = image.naturalWidth / graph.clientWidth
        const colors = context.getImageData(
          Math.floor(point.x * ratio) - 2,
          Math.floor(point.y * ratio) - 2,
          5,
          5
        ).data
        let marks = 0
        for (let i = 0; i < colors.length; i += 4)
          if (
            colors[i + 3] > 0 &&
            (colors[i] !== 248 ||
              colors[i + 1] !== 250 ||
              colors[i + 2] !== 252)
          )
            marks++
        return { width: image.naturalWidth, height: image.naturalHeight, marks }
      }, point)
    expect(decoded.width).toBeGreaterThan(100)
    expect(decoded.height).toBeGreaterThan(100)
    expect(decoded.marks).toBeGreaterThan(0)
  }
  await page.locator('#filter').click()
  await expect
    .poll(
      async () =>
        JSON.parse(
          (await page.locator('#graph').getAttribute('data-projection'))!
        ).proofs.length
    )
    .toBe(0)
  await page.locator('#projection').click()
  await expect(page.locator('#projection')).toHaveAttribute(
    'aria-pressed',
    'false'
  )
  await expect
    .poll(
      async () =>
        JSON.parse(
          (await page.locator('#graph').getAttribute('data-projection'))!
        ).visibleEdges.length
    )
    .toBe(2)
  const after = JSON.parse(
    (await page.locator('#graph').getAttribute('data-projection'))!
  )
  expect(after.sourceEdges).toBe(2)
  expect(after.selectedEdges).toEqual([])
  expect(errors).toEqual([])
})
