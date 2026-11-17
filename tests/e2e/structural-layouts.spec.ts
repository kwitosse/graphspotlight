import { expect, test, type Page } from '@playwright/test'

async function verifyBodies(page: Page): Promise<void> {
  await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')
  const evidence = await page.locator('#graph').evaluate((element) => {
    const boxes = JSON.parse((element as HTMLElement).dataset.boxes!) as Array<{
      id: string
      screen: { x: number; y: number }
      width: number
      height: number
      fill: string
    }>
    const canvas = element.querySelector('canvas')!,
      context = canvas.getContext('2d')!,
      ratio = canvas.width / canvas.clientWidth
    const samples = boxes.map((box) => {
      const color = context.getImageData(
        Math.floor(box.screen.x * ratio),
        Math.floor(box.screen.y * ratio),
        1,
        1
      ).data
      return {
        id: box.id,
        actual: [...color].slice(0, 3),
        expected: box.fill
          .match(/[\da-f]{2}/gi)!
          .map((hex) => parseInt(hex, 16))
      }
    })
    let overlaps = 0
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i],
          b = boxes[j]
        if (
          Math.abs(a.screen.x - b.screen.x) < (a.width + b.width) / 2 &&
          Math.abs(a.screen.y - b.screen.y) < (a.height + b.height) / 2
        )
          overlaps++
      }
    return { samples, overlaps }
  })
  expect(evidence.overlaps).toBe(0)
  for (const sample of evidence.samples)
    expect(sample.actual, `Painted ${sample.id}`).toEqual(sample.expected)
}
test('radial and metric rings separate actual measured Canvas rectangles and keep an exact pin', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/structural-layouts/')
  await verifyBodies(page)
  const original = JSON.parse(
    (await page.locator('#graph').getAttribute('data-boxes'))!
  ).find((node: { id: string }) => node.id === 'a')
  await page
    .getByRole('button', { name: 'Pin a at its current position' })
    .click()
  await verifyBodies(page)
  await page.getByRole('button', { name: 'Outgoing rings from c' }).click()
  await verifyBodies(page)
  const after = JSON.parse(
    (await page.locator('#graph').getAttribute('data-boxes'))!
  ).find((node: { id: string }) => node.id === 'a')
  expect({ x: after.x, y: after.y }).toEqual({ x: original.x, y: original.y })
  const report = JSON.parse(
    (await page.locator('#status').getAttribute('data-report'))!
  )
  expect(report.unreachableNodeKeys).toEqual(['a', 'b', 'd'])
  expect(report.hasRoutes).toBe(false)
  expect(report.hasLabelPlacements).toBe(false)
  await page.getByRole('button', { name: 'Release a', exact: true }).click()
  await verifyBodies(page)
  for (const name of ['Degree rings', 'Priority rings']) {
    await page.getByRole('button', { name }).click()
    await verifyBodies(page)
  }
  const box = (await page.locator('#graph').boundingBox())!,
    target = JSON.parse(
      (await page.locator('#graph').getAttribute('data-boxes'))!
    )[0]
  await page.mouse.click(
    box.x + target.screen.x + target.width / 2 - 2,
    box.y + target.screen.y
  )
  await expect(page.locator('#picked')).toHaveAttribute('data-node', target.id)
  expect(errors).toEqual([])
})

test('tree forests use measured bodies in both axes, reroot undirected trees and retain cyclic reference edges', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/structural-layouts/')
  await verifyBodies(page)
  await page
    .getByRole('button', { name: 'Strict forest TB', exact: true })
    .click()
  await verifyBodies(page)
  let report = JSON.parse(
    (await page.locator('#status').getAttribute('data-report'))!
  )
  expect(report.mode).toBe('strict')
  expect(report.sourceEdgeCount).toBe(5)
  expect(report.referenceEdgeKeys).toEqual([])
  const before = JSON.parse(
    (await page.locator('#graph').getAttribute('data-boxes'))!
  ).find((node: { id: string }) => node.id === 'a')
  await page
    .getByRole('button', { name: 'Pin a at its current position' })
    .click()
  await verifyBodies(page)
  await page
    .getByRole('button', { name: 'Strict forest LR', exact: true })
    .click()
  await verifyBodies(page)
  const after = JSON.parse(
    (await page.locator('#graph').getAttribute('data-boxes'))!
  ).find((node: { id: string }) => node.id === 'a')
  expect({ x: after.x, y: after.y }).toEqual({ x: before.x, y: before.y })
  await page.getByRole('button', { name: 'Release a', exact: true }).click()
  await verifyBodies(page)
  await page
    .getByRole('button', { name: 'Undirected root d', exact: true })
    .click()
  await verifyBodies(page)
  report = JSON.parse(
    (await page.locator('#status').getAttribute('data-report'))!
  )
  expect(report.rootKeys[0]).toBe('d')
  await page
    .getByRole('button', { name: 'Spanning cyclic graph', exact: true })
    .click()
  await verifyBodies(page)
  report = JSON.parse(
    (await page.locator('#status').getAttribute('data-report'))!
  )
  expect(report.sourceEdgeCount).toBe(6)
  expect(report.referenceEdgeKeys).toEqual(['da'])
  expect(report.hasRoutes).toBe(false)
  expect(report.hasLabelPlacements).toBe(false)
  expect(errors).toEqual([])
})
