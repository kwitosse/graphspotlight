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
  const scene = page.locator('pre[aria-label="Scene state"]')
  // It appears one update after the graph.
  await expect(scene).not.toBeEmpty()
  return JSON.parse((await scene.textContent()) ?? 'null')
}

for (const width of [390, 1280]) {
  test(`offscreen-neighborhood matches painted corner pixels at ${width}px`, async ({
    page
  }) => {
    await page.setViewportSize({ width, height: 850 })
    await page.goto(path + '&args=corners:true')
    const graph = page.getByRole('region', { name: 'Network graph' })
    await expect
      .poll(() =>
        graph.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
          const context = canvas.getContext('2d')!
          const size = 12
          // Edges are transparent in this scene. Red pixels belong to node bodies.
          function painted(x: number, y: number) {
            const pixels = context.getImageData(x, y, size, size).data
            for (let i = 0; i < pixels.length; i += 4) {
              if (
                pixels[i] > pixels[i + 1] + 12 &&
                pixels[i] > pixels[i + 2] + 12
              )
                return true
            }
            return false
          }
          return [
            painted(0, 0),
            painted(canvas.width - size, 0),
            painted(0, canvas.height - size),
            painted(canvas.width - size, canvas.height - size)
          ]
        })
      )
      .toEqual([false, true, false, true])
    await expect(graph.getByRole('button')).toHaveCount(2)
    await expect(
      graph.getByRole('button', { name: 'Center on Offscreen diamond' })
    ).toBeVisible()
    await expect(
      graph.getByRole('button', { name: 'Center on Offscreen rounded node' })
    ).toBeVisible()
    const { neighbors } = await readScene(page)
    expect(neighbors.map(({ id }) => id)).toEqual([
      'diamond-outside',
      'rounded-outside'
    ])
  })

  test(`offscreen-neighborhood shows horizontal neighbors on the right after panning at ${width}px`, async ({
    page
  }) => {
    await page.setViewportSize({ width, height: 850 })
    await page.goto(path)
    const graph = page.getByRole('region', { name: 'Network graph' })
    const collective = graph.getByRole('button', {
      name: '2 more offscreen neighbors'
    })
    await expect(collective).toBeVisible()
    const initial = await readScene(page)
    const bounds = (await graph.boundingBox())!
    const pan = initial.camera.height / 2 - 22
    const x = bounds.x + bounds.width / 2 - 32
    const y = bounds.y + 55
    await page.mouse.move(x, y + pan)
    await page.mouse.down()
    await page.mouse.move(x, y, { steps: 5 })
    await page.mouse.up()
    await expect
      .poll(async () => {
        const { camera } = await readScene(page)
        return {
          anchorY: camera.height / 2 - camera.center.y,
          zoom: camera.zoom
        }
      })
      .toEqual({ anchorY: 22, zoom: 1 })
    await expect(collective).toHaveText('→ 2 more')
    const button = (await collective.boundingBox())!
    expect(bounds.x + bounds.width - (button.x + button.width)).toBeCloseTo(9)
    await collective.press('Enter')
    await expect(
      graph
        .getByRole('group', { name: 'Offscreen neighbors' })
        .getByRole('button')
    ).toHaveText(['Archive', 'Gateway'])
  })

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

test('offscreen-neighborhood keeps a dense disclosure clear of its trigger and scrolls with keyboard focus', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 850 })
  await page.goto(path + '&args=dense:true')
  const graph = page.getByRole('region', { name: 'Network graph' })
  const trigger = graph.getByRole('button', {
    name: '20 more offscreen neighbors'
  })
  const list = graph.getByRole('group', { name: 'Offscreen neighbors' })
  await graph.evaluate((element) => {
    Object.assign(element.style, {
      width: '390px',
      height: '320px',
      border: '0',
      marginInlineStart: 'calc((100% - 390px) / 2)'
    })
  })
  await expect
    .poll(async () => (await readScene(page))?.camera)
    .toMatchObject({
      width: 390,
      height: 320
    })
  await expect(trigger).toBeVisible()
  await trigger.press('Enter')
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  const buttons = list.getByRole('button')
  await expect(buttons).toHaveCount(20)
  await expect(buttons.first()).toBeFocused()

  const frame = (await graph.boundingBox())!
  const triggerBox = (await trigger.boundingBox())!
  const listBox = (await list.boundingBox())!
  expect(listBox.y).toBeGreaterThanOrEqual(frame.y + 8)
  expect(listBox.y + listBox.height).toBeLessThanOrEqual(triggerBox.y - 8)
  expect(
    await list.evaluate((element) => element.scrollHeight)
  ).toBeGreaterThan(await list.evaluate((element) => element.clientHeight))
  for (let i = 1; i < 20; i++) await page.keyboard.press('Tab')
  await expect(buttons.last()).toBeFocused()
  expect(await list.evaluate((element) => element.scrollTop)).toBeGreaterThan(0)
  await expect(buttons.last()).toBeInViewport()
  await page.keyboard.press('Escape')
  await expect(list).toHaveCount(0)
  await expect(trigger).toBeFocused()
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
})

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
