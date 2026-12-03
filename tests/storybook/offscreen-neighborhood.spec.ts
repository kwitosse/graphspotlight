import { expect, test, type Page } from '@playwright/test'

const path =
  '/storybook/iframe.html?id=offscreen-neighborhood--follow-neighbor&viewMode=story'
const expectedNeighbors = [
  { id: 'archive', edgeIds: ['archive-primary', 'archive-secondary'] },
  { id: 'gateway', edgeIds: ['gateway-link'] },
  { id: 'backup', edgeIds: ['backup-link'] }
]

type Point = { x: number; y: number }
interface Scene {
  camera: { center: Point; zoom: number; width: number; height: number }
  selected: string[]
  sourcePositions: [string, Point][]
  viewNodes: string[]
  neighbors: typeof expectedNeighbors
}

async function readScene(page: Page): Promise<Scene> {
  return JSON.parse(
    (await page.locator('pre[aria-label="Scene state"]').textContent()) ??
      'null'
  )
}

for (const width of [390, 1280]) {
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    test(`offscreen-neighborhood keyboard choice at ${width}px with motion ${reducedMotion}`, async ({
      page
    }) => {
      await page.setViewportSize({ width, height: 850 })
      await page.emulateMedia({ reducedMotion })
      await page.goto(path)

      const graph = page.getByRole('region', { name: 'Network graph' })
      const direct = graph.getByRole('button', { name: 'Center on Backup' })
      const collective = graph.getByRole('button', {
        name: '2 more offscreen neighbors'
      })
      const list = graph.getByRole('group', {
        name: 'Offscreen neighbors',
        exact: true
      })
      await expect(graph.getByRole('button')).toHaveCount(2)
      await expect
        .poll(() => readScene(page))
        .toMatchObject({ neighbors: expectedNeighbors })
      const initial = await readScene(page)
      expect(initial.selected).toEqual(['router'])
      expect(initial.viewNodes).toEqual([
        'router',
        'desk',
        'relay',
        'archive',
        'gateway',
        'backup'
      ])
      expect(initial.sourcePositions.map(([id]) => id)).toContain('retired')
      const positions = Object.fromEntries(initial.sourcePositions)
      const projected = ({ x, y }: Point) => ({
        x: initial.camera.width / 2 + x * initial.camera.zoom,
        y: initial.camera.height / 2 + y * initial.camera.zoom
      })
      expect(projected(positions.desk).y + 18).toBeLessThan(
        initial.camera.height
      )
      expect(projected(positions.relay).y).toBeGreaterThan(
        initial.camera.height
      )
      expect(projected(positions.relay).y - 18).toBeLessThan(
        initial.camera.height
      )

      const left = (await direct.boundingBox())!
      const right = (await collective.boundingBox())!
      const frame = (await graph.boundingBox())!
      expect(left.x + left.width).toBeLessThan(right.x)
      for (const box of [left, right]) {
        expect(box.x).toBeGreaterThan(frame.x)
        expect(box.x + box.width).toBeLessThan(frame.x + frame.width)
        expect(box.y).toBeGreaterThan(frame.y)
        expect(box.y + box.height).toBeLessThan(frame.y + frame.height)
      }

      await graph.focus()
      await page.keyboard.press('Tab')
      await expect(direct).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(collective).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(collective).toHaveAttribute('aria-expanded', 'true')
      await expect(collective).toHaveAttribute(
        'aria-controls',
        (await list.getAttribute('id'))!
      )
      const listButtons = list.getByRole('button')
      await expect(listButtons).toHaveText(['Archive', 'Gateway'])
      await expect(listButtons.first()).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(list).toHaveCount(0)
      await expect(collective).toBeFocused()
      await expect(collective).toHaveAttribute('aria-expanded', 'false')

      await page.keyboard.press('Space')
      await page.keyboard.press('Tab')
      await expect(list.getByRole('button', { name: 'Gateway' })).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(
        page.getByText('Inspect scene state', { exact: true })
      ).toBeFocused()
      await expect(list).toHaveCount(0)

      await collective.focus()
      await page.keyboard.press('Enter')
      await page.keyboard.press('Tab')
      await page.keyboard.press('Enter')
      await expect(graph).toBeFocused()
      await expect(page.getByText('Camera centered on Gateway.')).toBeVisible()
      const arrived = await readScene(page)
      expect(arrived.camera).toMatchObject({
        center: positions.gateway,
        zoom: initial.camera.zoom
      })
      expect(arrived.selected).toEqual(initial.selected)
      expect(arrived.sourcePositions).toEqual(initial.sourcePositions)
      expect(arrived.neighbors.map(({ id }) => id)).not.toContain('gateway')

      await page.getByRole('button', { name: 'Reset camera' }).click()
      await expect.poll(() => readScene(page)).toEqual(initial)
      await expect(collective).toBeVisible()
      if (reducedMotion === 'no-preference') {
        await direct.click()
        await expect(page.getByText('Camera centered on Backup.')).toBeVisible()
        expect((await readScene(page)).camera.center).toEqual(positions.backup)
        await page.getByRole('button', { name: 'Reset camera' }).click()
        await collective.click()
        await list.getByRole('button', { name: 'Archive', exact: true }).click()
        await expect(
          page.getByText('Camera centered on Archive.')
        ).toBeVisible()
        expect((await readScene(page)).camera.center).toEqual(positions.archive)
      }
      await page.getByText('Copyable example', { exact: true }).click()
      await expect(page.getByRole('main').locator('pre code')).toContainText(
        'createOffscreenNeighborLayer'
      )
    })
  }
}

test('offscreen-neighborhood updates after real pan and wheel zoom, and clears with the anchor', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 850 })
  await page.goto(path)
  const graph = page.getByRole('region', { name: 'Network graph' })
  const collective = graph.getByRole('button', {
    name: '2 more offscreen neighbors'
  })
  await expect(collective).toBeVisible()
  const initial = await readScene(page)
  const bounds = (await graph.boundingBox())!
  const reset = page.getByRole('button', { name: 'Reset camera' })

  for (let i = 0; i < 3; i++) {
    await page.mouse.move(bounds.x + 290, bounds.y + 80)
    await page.mouse.down()
    await page.mouse.move(bounds.x + 40, bounds.y + 80, { steps: 5 })
    await page.mouse.up()
  }
  await expect
    .poll(async () => (await readScene(page)).neighbors.map(({ id }) => id))
    .toEqual(['desk', 'relay', 'gateway', 'backup'])
  await expect(
    graph.getByRole('button', { name: 'Center on Archive' })
  ).toHaveCount(0)
  expect((await readScene(page)).camera.zoom).toBe(initial.camera.zoom)
  await reset.click()
  await expect(collective).toBeVisible()

  await page.mouse.move(
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2
  )
  await page.mouse.wheel(0, 2200)
  await expect(graph.getByRole('button')).toHaveCount(0)
  const zoomed = await readScene(page)
  expect(zoomed.camera.zoom).toBeLessThan(initial.camera.zoom)
  expect(zoomed.neighbors).toEqual([])
  expect(zoomed.sourcePositions).toEqual(initial.sourcePositions)
  expect(zoomed.selected).toEqual(initial.selected)

  await reset.click()
  await expect(collective).toBeVisible()
  await collective.click()
  await expect(
    graph.getByRole('group', { name: 'Offscreen neighbors' })
  ).toBeVisible()
  const track = page.getByRole('checkbox', { name: 'Track Router' })
  await track.uncheck()
  await expect(graph.getByRole('button')).toHaveCount(0)
  await expect(
    graph.getByRole('group', { name: 'Offscreen neighbors' })
  ).toHaveCount(0)
  await track.check()
  await expect(collective).toBeVisible()
})
