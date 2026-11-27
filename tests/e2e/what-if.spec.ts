import { expect, test, type Page } from '@playwright/test'

interface DemoState {
  readonly mode: 'browse' | 'scenario'
  readonly status: 'idle' | 'current' | 'stale'
  readonly hypothesis: string | null
  readonly removedNodeIds: readonly string[]
  readonly removedEdgeIds: readonly string[]
  readonly lostNodeIds: readonly string[]
  readonly reroutedNodeIds: readonly string[]
  readonly sourceVersion: number
  readonly nodeCount: number
  readonly edgeCount: number
  readonly positions: readonly {
    id: string
    position: { x: number; y: number }
  }[]
  readonly selectedNodeIds: readonly string[]
  readonly selectedEdgeIds: readonly string[]
  readonly highlightedEdgeIds: readonly string[]
  readonly viewport: {
    width: number
    height: number
    zoom: number
    center: { x: number; y: number }
  }
}

const state = async (page: Page): Promise<DemoState> =>
  JSON.parse(
    (await page.locator('#state').getAttribute('data-state')) ?? '{}'
  ) as DemoState

/** Click a node on the canvas using the published world positions and viewport. */
async function clickNode(page: Page, id: string) {
  const { positions, viewport } = await state(page)
  const world = positions.find((item) => item.id === id)!.position
  await page
    .locator('#graph canvas')
    .first()
    .click({
      position: {
        x: (world.x - viewport.center.x) * viewport.zoom + viewport.width / 2,
        y: (world.y - viewport.center.y) * viewport.zoom + viewport.height / 2
      }
    })
}

/** Count canvas pixels painted in the "no route left" red. */
const redPixels = (page: Page) =>
  page
    .locator('#graph canvas')
    .first()
    .evaluate((element) => {
      const canvas = element as HTMLCanvasElement
      const { data } = canvas
        .getContext('2d')!
        .getImageData(0, 0, canvas.width, canvas.height)
      let count = 0
      for (let i = 0; i < data.length; i += 4)
        if (data[i] === 220 && data[i + 1] === 38 && data[i + 2] === 38) count++
      return count
    })

test('what-if removes items hypothetically and discard restores the canonical view', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.setViewportSize({ width: 1400, height: 1000 })
  await page.goto('/vanilla/what-if/')
  await expect(page.locator('#results')).toHaveAttribute('data-status', 'idle')

  // Browse mode: a canvas click selects normally.
  await clickNode(page, 'checkout')
  await expect
    .poll(async () => (await state(page)).selectedNodeIds)
    .toEqual(['checkout'])
  const before = await state(page)
  expect(before).toMatchObject({ mode: 'browse', nodeCount: 15, edgeCount: 20 })

  await page.getByRole('button', { name: 'Start what-if' }).click()
  await expect(page.locator('#results')).toHaveAttribute(
    'data-status',
    'current'
  )

  // Scenario mode: a canvas click removes instead of selecting.
  await clickNode(page, 'lb-a')
  await expect
    .poll(async () => (await state(page)).removedNodeIds)
    .toEqual(['lb-a'])
  let current = await state(page)
  expect(current.selectedNodeIds).toEqual(['checkout'])
  expect(current.lostNodeIds).toEqual([])
  expect(current.reroutedNodeIds).toContain('checkout')
  await expect(page.locator('[data-fact="result"]')).toContainText(
    'every node reachable before stays reachable'
  )

  // Path evidence: show the alternative route through load balancer B.
  const checkout = page.locator(
    'ol[data-kind="rerouted"] li[data-node="checkout"]'
  )
  await expect(checkout).toContainText(
    'Alternative: Storefront → CDN → Load balancer B → API gateway → Checkout'
  )
  await checkout.getByRole('button', { name: 'Show route' }).click()
  await expect
    .poll(async () => (await state(page)).highlightedEdgeIds)
    .toEqual(['storefront-cdn', 'cdn-lb-b', 'lb-b-api', 'api-checkout'])

  // Removing the second balancer leaves no route behind the CDN.
  await page
    .locator('#node-toggles')
    .getByRole('button', { name: 'Load balancer B' })
    .click()
  current = await state(page)
  expect(current.lostNodeIds).toHaveLength(10)
  expect(current.lostNodeIds).toContain('psp')
  await expect(
    page.locator('ol[data-kind="lost"] li[data-node="mailer"]')
  ).toContainText('Alternative: none in this scenario')
  await expect(page.locator('[data-fact="hypothesis"]')).toHaveText(
    'Without Load balancer A, Load balancer B'
  )
  await expect(page.locator('[data-fact="scope"]')).toContainText('Storefront')
  await expect(page.locator('[data-fact="data-state"]')).toContainText(
    `source version ${String(before.sourceVersion)}`
  )
  await expect.poll(() => redPixels(page)).toBeGreaterThan(100)

  // The canonical graph never changed while the scenario was active.
  expect(current.positions).toEqual(before.positions)
  expect(current.sourceVersion).toBe(before.sourceVersion)
  expect([current.nodeCount, current.edgeCount]).toEqual([15, 20])

  await page.getByRole('button', { name: 'Discard scenario' }).click()
  const after = await state(page)
  expect(after).toMatchObject({
    mode: 'browse',
    status: 'idle',
    removedNodeIds: [],
    lostNodeIds: [],
    highlightedEdgeIds: [],
    selectedNodeIds: ['checkout'],
    sourceVersion: before.sourceVersion,
    nodeCount: 15,
    edgeCount: 20
  })
  expect(after.positions).toEqual(before.positions)
  await expect.poll(() => redPixels(page)).toBe(0)
  await expect(page.locator('#results')).toContainText('No scenario yet')
  expect(errors).toEqual([])
})

test('what-if covers parallel links, reverse direction and the stale policy', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/what-if/')
  await page.getByRole('button', { name: 'Start what-if' }).click()

  // One of two parallel payment links: the provider stays reachable.
  await page.locator('summary', { hasText: 'Remove links' }).click()
  await page.locator('#edge-toggles [data-edge="psp-link-1"]').click()
  let current = await state(page)
  expect(current.lostNodeIds).toEqual([])
  expect(current.reroutedNodeIds).toEqual(['psp'])

  // Reverse question: who can still reach the primary database without Auth
  // and Checkout? Only the undirected replica link remains.
  await page.locator('#edge-toggles [data-edge="psp-link-1"]').click()
  await page.locator('#root').selectOption('db-primary')
  await page.locator('#direction').selectOption('in')
  for (const name of ['Auth', 'Checkout'])
    await page
      .locator('#node-toggles')
      .getByRole('button', { name, exact: true })
      .click()
  current = await state(page)
  expect(current.lostNodeIds).toEqual([])
  expect(current.reroutedNodeIds).toEqual(
    expect.arrayContaining(['api', 'storefront', 'cdn'])
  )
  expect(current.reroutedNodeIds).not.toContain('catalog')
  await expect(
    page.locator('ol[data-kind="rerouted"] li[data-node="api"]')
  ).toContainText(
    'Alternative: API gateway → Catalog → DB replica → DB primary'
  )
  await expect(
    page.locator('ol[data-kind="rerouted"] li[data-node="storefront"]')
  ).toContainText('DB replica → DB primary')

  // A real source update makes the result stale until it is recomputed.
  await page
    .getByRole('button', { name: 'Simulate a source update (adds a link)' })
    .click()
  await expect(page.locator('#results')).toHaveAttribute('data-status', 'stale')
  await expect(page.locator('#results')).toContainText('Result is stale')
  await expect(
    page.locator('#results').getByRole('button', { name: 'Show route' }).first()
  ).toBeDisabled()
  await page
    .getByRole('button', { name: 'Recompute on current source' })
    .click()
  await expect(page.locator('#results')).toHaveAttribute(
    'data-status',
    'current'
  )
  current = await state(page)
  expect(current.edgeCount).toBe(21)
  // The new link gives a shorter alternative for the API gateway.
  await expect(
    page.locator('ol[data-kind="rerouted"] li[data-node="api"]')
  ).toContainText('Alternative: API gateway → Catalog → DB primary')

  // Small screens keep the page within the viewport.
  await page.setViewportSize({ width: 390, height: 844 })
  // The canvas follows its container through a ResizeObserver.
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      )
    )
    .toBe(true)
  await expect(page.locator('#graph canvas').first()).toBeVisible()
  expect(errors).toEqual([])
})
