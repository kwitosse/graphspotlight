import { expect, test, type Page } from '@playwright/test'

test('constrained deployment DAG honors explicit stages on measured Canvas and reports conflicts', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/structural-layouts/')
  await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')
  await page
    .getByRole('button', { name: 'Deployment stages', exact: true })
    .click()
  await verifyBodies(page)
  const report = JSON.parse(
    (await page.locator('#status').getAttribute('data-report'))!
  )
  expect(report.ranks).toEqual([
    { layer: 0, nodeKeys: ['a', 'x'] },
    { layer: 1, nodeKeys: ['c', 'b'] },
    { layer: 2, nodeKeys: ['z'] },
    { layer: 3, nodeKeys: ['d', 'e', 'y'] }
  ])
  expect(report.sourceEdgeCount).toBe(5)
  expect(report.hasRoutes).toBe(false)
  const boxes = JSON.parse(
    (await page.locator('#graph').getAttribute('data-boxes'))!
  ) as Array<{
    id: string
    x: number
    y: number
    screen: { x: number; y: number }
  }>
  const a = boxes.find((n) => n.id === 'a')!,
    b = boxes.find((n) => n.id === 'b')!,
    c = boxes.find((n) => n.id === 'c')!,
    d = boxes.find((n) => n.id === 'd')!
  expect(a.x).toBeLessThan(b.x)
  expect(b.x).toBeLessThan(d.x)
  expect(c.y).toBeLessThan(b.y)
  const bounds = (await page.locator('#graph').boundingBox())!
  await page.mouse.click(bounds.x + b.screen.x, bounds.y + b.screen.y)
  await expect(page.locator('#picked')).toHaveAttribute('data-node', 'b')
  await page.getByRole('button', { name: 'Export PNG' }).click()
  const decoded = await page.locator('#exported').evaluate(async (element) => {
    const image = element as HTMLImageElement
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    let highPriority = 0,
      mediumPriority = 0
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] === 141 && data[i + 1] === 182 && data[i + 2] === 255)
        highPriority++
      if (data[i] === 171 && data[i + 1] === 200 && data[i + 2] === 255)
        mediumPriority++
    }
    return {
      width: image.naturalWidth,
      height: image.naturalHeight,
      expectedWidth: Number(image.dataset.width),
      expectedHeight: Number(image.dataset.height),
      camera: image.dataset.cameraUnchanged,
      highPriority,
      mediumPriority
    }
  })
  expect(decoded.width).toBe(decoded.expectedWidth)
  expect(decoded.height).toBe(decoded.expectedHeight)
  expect(decoded.camera).toBe('true')
  expect(decoded.highPriority).toBeGreaterThan(100)
  expect(decoded.mediumPriority).toBeGreaterThan(100)
  await page.getByRole('button', { name: 'Try a stage conflict' }).click()
  await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'error')
  const conflict = JSON.parse(
    (await page.locator('#diagnostics').textContent())!
  )
  expect(conflict).toEqual({
    kind: 'conflict',
    nodeKeys: ['b'],
    edgeKeys: ['ab']
  })
  expect(errors).toEqual([])
})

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
  const target = JSON.parse(
    (await page.locator('#graph').getAttribute('data-boxes'))!
  )[0]
  await page.locator('#graph canvas').click({
    position: { x: target.screen.x + target.width / 2 - 2, y: target.screen.y }
  })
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
    .getByRole('button', { name: 'Trees, top to bottom', exact: true })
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
    .getByRole('button', { name: 'Trees, left to right', exact: true })
    .click()
  await verifyBodies(page)
  const after = JSON.parse(
    (await page.locator('#graph').getAttribute('data-boxes'))!
  ).find((node: { id: string }) => node.id === 'a')
  expect({ x: after.x, y: after.y }).toEqual({ x: before.x, y: before.y })
  await page.getByRole('button', { name: 'Release a', exact: true }).click()
  await verifyBodies(page)
  await page
    .getByRole('button', {
      name: 'Tree from d, ignoring direction',
      exact: true
    })
    .click()
  await verifyBodies(page)
  report = JSON.parse(
    (await page.locator('#status').getAttribute('data-report'))!
  )
  expect(report.rootKeys[0]).toBe('d')
  await page
    .getByRole('button', { name: 'Tree from a graph with cycles', exact: true })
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
