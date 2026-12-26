import { expect, test, type Page } from '@playwright/test'
import { pictureSettled } from './support/paint.js'

interface Rect {
  x: number
  y: number
  width: number
  height: number
}
interface LaneEvidence {
  id: string
  label: string
  missing: boolean
  nodeKeys: string[]
  rect: Rect
  header: Rect
  screen: Rect
  headerScreen: Rect
}
interface BoxEvidence {
  id: string
  fill: string
  world: Rect
  screen: Rect
}

const contains = (outer: Rect, inner: Rect) =>
  inner.x >= outer.x - 0.5 &&
  inner.y >= outer.y - 0.5 &&
  inner.x + inner.width <= outer.x + outer.width + 0.5 &&
  inner.y + inner.height <= outer.y + outer.height + 0.5
const intersects = (a: Rect, b: Rect) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height

async function evidence(page: Page) {
  await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'true')
  const graph = page.locator('#graph')
  return {
    lanes: JSON.parse(
      (await graph.getAttribute('data-lanes'))!
    ) as LaneEvidence[],
    boxes: JSON.parse(
      (await graph.getAttribute('data-boxes'))!
    ) as BoxEvidence[],
    report: JSON.parse(
      (await page.locator('#status').getAttribute('data-report'))!
    ) as {
      direction: string
      lanes: string[]
      emptyLaneIds: string[]
      missingNodeKeys: string[]
      crossLaneEdgeKeys: string[]
      stableBaselineUsed: boolean
      ranks: { layer: number; nodeKeys: string[] }[]
    }
  }
}

/** Every card sits inside its own lane, clear of every header, painted in its team colour. */
async function verifyLanes(page: Page) {
  const result = await evidence(page)
  const laneOf = new Map(
    result.lanes.flatMap((lane) => lane.nodeKeys.map((key) => [key, lane]))
  )
  for (const box of result.boxes) {
    const lane = laneOf.get(box.id)!
    expect(contains(lane.rect, box.world), `${box.id} inside ${lane.id}`).toBe(
      true
    )
    for (const other of result.lanes)
      expect(
        intersects(box.world, other.header),
        `${box.id} clear of ${other.id} header`
      ).toBe(false)
  }
  for (let i = 0; i < result.boxes.length; i++)
    for (let j = i + 1; j < result.boxes.length; j++)
      expect(
        intersects(result.boxes[i].world, result.boxes[j].world),
        `${result.boxes[i].id} vs ${result.boxes[j].id}`
      ).toBe(false)
  await pictureSettled(page.locator('#graph canvas').first())
  const painted = await page.locator('#graph').evaluate((element, boxes) => {
    const canvas = element.querySelector('canvas')!
    const context = canvas.getContext('2d')!
    const ratio = canvas.width / canvas.clientWidth
    return boxes.map((box) => {
      const data = context.getImageData(
        // On a phone the name of the card above can cover the middle.
        Math.floor((box.screen.x + box.screen.width * 0.92) * ratio),
        Math.floor((box.screen.y + box.screen.height * 0.85) * ratio),
        1,
        1
      ).data
      return {
        id: box.id,
        actual: [data[0], data[1], data[2]],
        expected: box.fill.match(/[\da-f]{2}/gi)!.map((h) => parseInt(h, 16))
      }
    })
  }, result.boxes)
  for (const sample of painted)
    expect(sample.actual, `painted ${sample.id}`).toEqual(sample.expected)
  // A lane header band is painted where the layout says it is.
  const headerPixel = await page.locator('#graph').evaluate((element, lane) => {
    const canvas = element.querySelector('canvas')!
    const ratio = canvas.width / canvas.clientWidth
    const data = canvas
      .getContext('2d')!
      .getImageData(
        Math.floor((lane.headerScreen.x + lane.headerScreen.width - 6) * ratio),
        Math.floor(
          (lane.headerScreen.y + lane.headerScreen.height / 2) * ratio
        ),
        1,
        1
      ).data
    return [data[0], data[1], data[2]]
  }, result.lanes[0])
  expect(headerPixel).not.toEqual([255, 255, 255])
  return result
}

test('team lanes explain ownership, survive filter/insert/resize and report stage conflicts', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/team-lanes/')

  const initial = await verifyLanes(page)
  expect(initial.report.lanes).toEqual([
    'platform',
    'payments',
    'checkout',
    'data',
    'unassigned'
  ])
  expect(initial.report.missingNodeKeys).toEqual(['legacy-cron'])
  expect(initial.report.crossLaneEdgeKeys).toContain('postgres->ledger')
  await expect(page.locator('#legend li')).toHaveCount(5)
  await expect(
    page.locator('#legend li[data-lane="unassigned"]')
  ).toContainText('services with no team value')
  // Stages read left to right: every dependency target starts after its source.
  const byId = new Map(initial.boxes.map((b) => [b.id, b]))
  for (const key of initial.report.crossLaneEdgeKeys) {
    const [source, target] = key.split('->')
    expect(byId.get(target)!.world.x).toBeGreaterThan(
      byId.get(source)!.world.x + byId.get(source)!.world.width
    )
  }

  // Investigation: click postgres and read which teams to page.
  const postgres = byId.get('postgres')!.screen
  const bounds = (await page.locator('#graph').boundingBox())!
  await page.mouse.click(
    bounds.x + postgres.x + postgres.width / 2,
    bounds.y + postgres.y + postgres.height / 2
  )
  await expect(page.locator('#impact')).toContainText('If postgres fails, page')
  const impact = JSON.parse(
    (await page.locator('#impact').getAttribute('data-impact'))!
  )
  expect(Object.keys(impact).sort()).toEqual([
    'checkout',
    'data',
    'payments',
    'unassigned'
  ])
  expect(impact.payments).toEqual(['ledger', 'payments-api'])

  // Filter: the hidden team's lane stays as an explained empty band.
  await page.getByRole('button', { name: 'Hide Data & Reporting' }).click()
  const filtered = await verifyLanes(page)
  expect(filtered.report.lanes).toEqual(initial.report.lanes)
  expect(filtered.report.emptyLaneIds).toEqual(['data'])
  await expect(page.locator('#legend li[data-lane="data"]')).toContainText(
    'empty'
  )
  for (const id of ['platform', 'payments', 'checkout'])
    expect(filtered.lanes.find((l) => l.id === id)!.rect.y).toBe(
      initial.lanes.find((l) => l.id === id)!.rect.y
    )
  await page.getByRole('button', { name: 'Hide Data & Reporting' }).click()
  await verifyLanes(page)

  // Insert: earlier stages are kept, the new service joins its team.
  await page.getByRole('button', { name: 'Add fraud-check service' }).click()
  const inserted = await verifyLanes(page)
  expect(inserted.report.stableBaselineUsed).toBe(true)
  expect(inserted.lanes.find((l) => l.id === 'payments')!.nodeKeys).toContain(
    'fraud-check'
  )
  const stage = (r: typeof initial.report, key: string) =>
    r.ranks.find((rank) => rank.nodeKeys.includes(key))!.layer
  for (const key of ['postgres', 'kafka', 'identity', 'ledger', 'cart'])
    expect(stage(inserted.report, key)).toBe(stage(initial.report, key))

  // Resize: only the owning lane grows.
  const height = (r: Awaited<ReturnType<typeof evidence>>, id: string) =>
    r.lanes.find((l) => l.id === id)!.rect.height
  await page.getByRole('button', { name: 'Enlarge ledger card' }).click()
  const resized = await verifyLanes(page)
  expect(height(resized, 'payments')).toBeGreaterThan(
    height(inserted, 'payments')
  )
  expect(height(resized, 'platform')).toBe(height(inserted, 'platform'))

  // Direction: same lanes, stages now top to bottom.
  await page.getByRole('button', { name: 'Flow top to bottom' }).click()
  const vertical = await verifyLanes(page)
  expect(vertical.report.direction).toBe('TB')
  expect(vertical.report.lanes).toEqual(initial.report.lanes)

  // Conflict: the DAG explains the bad stage; the last arrangement stays.
  await page
    .getByRole('button', { name: 'Force payments-api into stage 0' })
    .click()
  await expect(page.locator('#graph')).toHaveAttribute('data-ready', 'error')
  await expect(page.locator('#status')).toHaveAttribute('data-error', 'true')
  await expect(page.locator('#status')).toContainText(
    'Stage conflict for payments-api'
  )
  const conflict = JSON.parse(
    (await page.locator('#diagnostics').textContent())!
  )
  expect(conflict).toMatchObject({
    name: 'DagConstraintError',
    kind: 'conflict',
    nodeKeys: ['payments-api']
  })

  await page.getByRole('button', { name: 'Reset' }).click()
  const reset = await verifyLanes(page)
  expect(reset.report).toEqual(initial.report)
  expect(errors).toEqual([])
})

test('team lanes fit a phone-width viewport without page errors', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/vanilla/team-lanes/')
  const result = await verifyLanes(page)
  const graph = (await page.locator('#graph').boundingBox())!
  for (const lane of result.lanes) {
    expect(lane.screen.x).toBeGreaterThanOrEqual(-1)
    expect(lane.screen.x + lane.screen.width).toBeLessThanOrEqual(
      graph.width + 1
    )
  }
  const scroll = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  )
  expect(scroll).toBeLessThanOrEqual(0)
  expect(errors).toEqual([])
})
