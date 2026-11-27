import { expect, test } from '@playwright/test'

test('semantic summaries expose Count/Sum, retain weight-only selection and export the picked visible edge', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/exploration/')
  await page.locator('#aggregation-fixture').click()
  const state = async () =>
    JSON.parse(
      (await page.locator('#graph').getAttribute('data-aggregation')) ?? '{}'
    )
  await expect.poll(async () => (await state()).sourceEdges?.length).toBe(4)
  const original = await state()
  await page.locator('#aggregation-enable').click()
  await expect.poll(async () => (await state()).proofs?.length).toBe(1)
  const aggregated = await state(),
    proof = aggregated.proofs[0],
    id = proof.visibleKey
  expect(aggregated.sourceVersion).toBe(original.sourceVersion)
  expect(aggregated.visibleEdgeIds).toHaveLength(3)
  expect(proof.sourceEdgeKeys).toEqual(['calls', 'retry'])
  expect(proof.aggregation).toMatchObject({
    key: ['http'],
    count: 2,
    sum: 5,
    contributions: [
      { edgeKey: 'calls', weight: 2 },
      { edgeKey: 'retry', weight: 3 }
    ]
  })
  await page.locator('#aggregation-source').click()
  await expect
    .poll(async () => (await state()).selectedEdgeIds)
    .toEqual(['calls'])
  // The controls sit below the graph; bring the graph back into view.
  await page.locator('#graph').scrollIntoViewIfNeeded()
  const bounds = (await page.locator('#graph').boundingBox())!,
    midpoint = JSON.parse(
      (await page.locator('#graph').getAttribute('data-aggregation-midpoint'))!
    )
  let picked: { x: number; y: number } | undefined
  for (const offset of [-12, -8, -4, 0, 4, 8, 12]) {
    await page.mouse.click(
      bounds.x + midpoint.x,
      bounds.y + midpoint.y + offset
    )
    if (
      (await page
        .locator('#aggregation-status')
        .getAttribute('data-picked')) === id
    ) {
      picked = { x: midpoint.x, y: midpoint.y + offset }
      break
    }
  }
  expect(picked, 'Real Canvas edge pick').toBeDefined()
  await expect(page.locator('#aggregation-status')).toContainText(
    'Count 2, Sum 5'
  )
  await page.locator('#aggregation-select').click()
  await expect.poll(async () => (await state()).selectedEdgeIds).toEqual([id])
  await page.locator('#aggregation-weight').click()
  await expect
    .poll(async () => (await state()).proofs?.[0]?.aggregation.sum)
    .toBe(23)
  expect((await state()).selectedEdgeIds).toEqual([id])
  const updatedVersion = (await state()).sourceVersion
  await page.locator('#projection-export').click()
  await expect(page.locator('#projection-proof')).toHaveAttribute(
    'data-camera-unchanged',
    'true'
  )
  expect(
    await page.locator('#projection-proof').getAttribute('data-svg')
  ).toContain('2 relationships; sum 23')
  for (const selector of ['#projection-png', '#projection-svg']) {
    const result = await page
      .locator(selector)
      .evaluate(async (element, point) => {
        const image = element as HTMLImageElement
        await image.decode()
        const canvas = document.createElement('canvas')
        canvas.width = image.naturalWidth
        canvas.height = image.naturalHeight
        const ctx = canvas.getContext('2d')!
        ctx.drawImage(image, 0, 0)
        const ratio =
          canvas.width /
          (document.querySelector('#graph') as HTMLElement).clientWidth
        const bytes = ctx.getImageData(
          Math.floor(point.x * ratio) - 3,
          Math.floor(point.y * ratio) - 3,
          7,
          7
        ).data
        let marks = 0
        for (let i = 0; i < bytes.length; i += 4)
          if (
            bytes[i + 3] > 0 &&
            (bytes[i] !== 248 || bytes[i + 1] !== 250 || bytes[i + 2] !== 252)
          )
            marks++
        return { width: canvas.width, marks }
      }, picked!)
    expect(result.width).toBeGreaterThan(100)
    expect(result.marks).toBeGreaterThan(0)
  }
  await page.locator('#aggregation-filter').click()
  await expect.poll(async () => (await state()).proofs?.length).toBe(0)
  expect((await state()).sourceVersion).toBe(updatedVersion)
  expect((await state()).selectedEdgeIds).toEqual([])
  await page.locator('#aggregation-source').click()
  await page.locator('#aggregation-enable').click()
  await expect.poll(async () => (await state()).proofs?.length).toBe(1)
  expect((await state()).selectedEdgeIds).toEqual(['calls'])
  await page.locator('#aggregation-disable').click()
  await expect.poll(async () => (await state()).visibleEdgeIds?.length).toBe(4)
  expect((await state()).selectedEdgeIds).toEqual(['calls'])
  expect((await state()).sourceVersion).toBe(updatedVersion)
  expect(errors).toEqual([])
})
