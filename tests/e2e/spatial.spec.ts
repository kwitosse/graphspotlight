import { expect, test, type Locator, type Page } from '@playwright/test'
import { pictureSettled, scrollSettled } from './support/paint.js'

interface SpatialState {
  view: '3d' | '2d'
  mode: 'xyz' | 'layers'
  projection: string
  camera: {
    yaw: number
    pitch: number
    distance: number
    target: { x: number; y: number; z: number }
  }
  camera2d: { center: { x: number; y: number }; zoom: number }
  selected3d: string | null
  selected2d: string[]
  selectedScreen2d: { x: number; y: number } | null
  highlight: string[] | null
  graphVersion: number
  sceneVersion: number
  placed: string[]
  excluded: [string, string][]
  selected: string | null
  selectedPosition: { x: number; y: number; z: number } | null
  selectedScreen: {
    x: number
    y: number
    depth: number
    visible: boolean
  } | null
  positions2d: [string, { x: number; y: number } | null][]
  frame: number
}

async function state(host: Locator): Promise<SpatialState> {
  return JSON.parse(
    (await host.getAttribute('data-spatial-state'))!
  ) as SpatialState
}

async function clickDrawnNode(page: Page, host: Locator, label: string) {
  const list = page.getByRole('list', { name: 'Devices' })
  await list.getByRole('button', { name: label, exact: true }).click()
  // A change of size or view before this call can still be under way.
  await pictureSettled(host.locator('canvas'))
  const { selectedScreen, selected } = await state(host)
  expect(selectedScreen?.visible).toBe(true)
  await host.locator('canvas').focus()
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await state(host)).selected).toBeNull()
  // Moving the focus from the list to the canvas scrolled the page.
  await scrollSettled(page)
  const box = (await host.locator('canvas').boundingBox())!
  await page.mouse.click(
    box.x + selectedScreen!.x + 2,
    box.y + selectedScreen!.y + 1
  )
  await expect.poll(async () => (await state(host)).selected).toBe(selected)
}

test('renders surveyed XYZ positions, picks what is drawn and keeps source data unchanged', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/spatial/index.html')
  const host = page.locator('#spatial')
  const canvas = host.locator('canvas')
  await expect(canvas).toBeVisible()
  await expect(canvas).toHaveAttribute('aria-roledescription', 'spatial graph')

  const initial = await state(host)
  expect(initial.mode).toBe('xyz')
  expect(initial.projection).toBe('orthographic')
  expect(initial.placed).toHaveLength(18)
  expect(initial.excluded).toEqual([
    ['mon', 'missing-coordinates'],
    ['sensor', 'invalid-coordinates']
  ])
  await expect(page.locator('#excluded')).toContainText(
    'Monitoring probe: missing coordinates'
  )

  // Canvas actually painted something other than the background.
  const painted = await canvas.evaluate((element: HTMLCanvasElement) => {
    const context = element.getContext('2d')!
    const { data } = context.getImageData(0, 0, element.width, element.height)
    const colors = new Set<number>()
    for (let i = 0; i < data.length; i += 64)
      colors.add((data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!)
    return colors.size
  })
  expect(painted).toBeGreaterThan(10)

  // Select from the list (accessible path).
  await page
    .getByRole('list', { name: 'Devices' })
    .getByRole('button', { name: 'Database primary', exact: true })
    .click()
  await expect(page.locator('#details')).toContainText('Database primary')
  await expect(page.locator('#status')).toContainText(
    'Selected Database primary, Hall length 38 m'
  )

  // Clicking where the renderer drew a node selects exactly that node.
  await clickDrawnNode(page, host, 'Spine 2')
  await clickDrawnNode(page, host, 'File storage')
  // Clicking empty space clears the selection.
  const box = (await canvas.boundingBox())!
  await page.mouse.click(box.x + 8, box.y + 8)
  await expect.poll(async () => (await state(host)).selected).toBeNull()

  const after = await state(host)
  expect(after.positions2d).toEqual(initial.positions2d)
  expect(after.graphVersion).toBe(initial.graphVersion)
  expect(errors).toEqual([])
})

test('orbit, zoom, projection and layers change only the view; data updates flow through', async ({
  page
}) => {
  await page.goto('/vanilla/spatial/index.html')
  const host = page.locator('#spatial')
  const canvas = host.locator('canvas')
  const start = await state(host)

  await canvas.focus()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('+')
  const keyed = await state(host)
  expect(keyed.camera.yaw).not.toBeCloseTo(start.camera.yaw)
  expect(keyed.camera.pitch).toBeGreaterThan(start.camera.pitch)
  expect(keyed.camera.distance).toBeLessThan(start.camera.distance)

  const box = (await canvas.boundingBox())!
  await page.mouse.move(box.x + 30, box.y + 30)
  await page.mouse.down()
  await page.mouse.move(box.x + 130, box.y + 60, { steps: 5 })
  await page.mouse.up()
  const dragged = await state(host)
  expect(dragged.camera.yaw).not.toBeCloseTo(keyed.camera.yaw)
  expect(dragged.graphVersion).toBe(start.graphVersion)
  expect(dragged.positions2d).toEqual(start.positions2d)

  await page.getByLabel('Perspective').check()
  await expect
    .poll(async () => (await state(host)).projection)
    .toBe('perspective')
  await page.getByRole('button', { name: 'Top' }).click()
  await page.getByRole('button', { name: 'Fit all' }).click()

  // Data update: raise the selected device by one metre.
  await page
    .getByRole('list', { name: 'Devices' })
    .getByRole('button', { name: 'Web 1', exact: true })
    .click()
  expect((await state(host)).selectedPosition).toEqual({ x: 30, y: 2, z: 8.5 })
  await page.getByRole('button', { name: 'Raise selected 1 m' }).click()
  await expect
    .poll(async () => (await state(host)).selectedPosition?.z)
    .toBe(9.5)
  const raised = await state(host)
  expect(raised.graphVersion).toBeGreaterThan(start.graphVersion)
  expect(raised.sceneVersion).toBe(raised.graphVersion)
  expect(raised.positions2d).toEqual(start.positions2d)

  // Named layers over unchanged 2D positions.
  await page.getByLabel('Network layers').check()
  await expect.poll(async () => (await state(host)).mode).toBe('layers')
  const layered = await state(host)
  expect(layered.placed).toHaveLength(20)
  expect(layered.excluded).toEqual([])
  await expect(page.locator('#legend')).toContainText('Storage · layer 4 (4)')
  await expect(
    page.getByRole('button', { name: 'Raise selected 1 m' })
  ).toBeDisabled()

  // Resize keeps drawing and picking consistent.
  await page.setViewportSize({ width: 700, height: 900 })
  await canvas.scrollIntoViewIfNeeded()
  await expect
    .poll(async () => (await state(host)).frame)
    .toBeGreaterThan(layered.frame)
  await clickDrawnNode(page, host, 'Leaf C')

  const download = page.locator('#download')
  await page.getByRole('button', { name: 'Export PNG' }).click()
  await expect(download).toBeVisible()
  await expect(page.locator('#status')).toContainText(
    'PNG of the current projection'
  )
})

const selectList = (page: Page, label: string) =>
  page
    .getByRole('list', { name: 'Devices' })
    .getByRole('button', { name: label, exact: true })
    .click()

test('answers the task: dependents of Leaf C are highlighted with their heights', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/spatial/index.html')
  const host = page.locator('#spatial')
  const dependents = page.getByRole('button', { name: 'Show dependents' })
  await expect(dependents).toBeDisabled()

  // Search + Enter selects and centers without touching the canvas.
  await page.getByLabel('Find device').fill('leaf c')
  await expect(
    page.getByRole('list', { name: 'Devices' }).getByRole('button')
  ).toHaveCount(1)
  await page.getByLabel('Find device').press('Enter')
  await expect.poll(async () => (await state(host)).selected).toBe('leaf-c')
  const centered = await state(host)
  expect(centered.camera.target).toEqual(centered.selectedPosition)
  await page.getByLabel('Find device').fill('')

  await dependents.click()
  await expect(page.locator('#status')).toContainText(
    '6 device(s) depend on Leaf C'
  )
  await expect(page.locator('#status')).toContainText('Database primary 8.5 m')
  await expect(page.locator('#status')).toContainText('1 not placed in 3D')
  const highlighted = await state(host)
  expect(highlighted.highlight).toContain('leaf-c')
  expect(highlighted.highlight).toContain('db-1')
  expect(highlighted.highlight).not.toContain('spine-1')

  await page.getByRole('button', { name: 'Clear highlight' }).click()
  await expect.poll(async () => (await state(host)).highlight).toBeNull()
  expect(errors).toEqual([])
})

test('keyboard traversal selects devices in label order without a focus trap', async ({
  page
}) => {
  await page.goto('/vanilla/spatial/index.html')
  const host = page.locator('#spatial')
  const canvas = host.locator('canvas')
  await canvas.focus()
  await page.keyboard.press(']')
  const first = (await state(host)).selected
  expect(first).not.toBeNull()
  await page.keyboard.press(']')
  const second = (await state(host)).selected
  expect(second).not.toBe(first)
  await page.keyboard.press('[')
  expect((await state(host)).selected).toBe(first)
  await page.keyboard.press('Enter')
  const entered = await state(host)
  expect(entered.camera.target).toEqual(entered.selectedPosition)
  await page.keyboard.press('Tab')
  await expect(canvas).not.toBeFocused()
})

test('2D and 3D share selection and data while each keeps its own camera', async ({
  page
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/spatial/index.html')
  const host = page.locator('#spatial')
  const diagram = page.locator('#diagram')

  await selectList(page, 'Web 1')
  await page.locator('#spatial canvas').focus()
  await page.keyboard.press('ArrowLeft')
  const camera3d = (await state(host)).camera

  await page.getByLabel('2D diagram').check()
  await expect.poll(async () => (await state(host)).view).toBe('2d')
  await expect(diagram).toBeVisible()
  await expect(host).toHaveClass(/inactive/)
  const in2d = await state(host)
  expect(in2d.selected2d).toEqual(['web-1'])
  expect(in2d.selected3d).toBe('web-1')
  await expect(
    page.getByRole('button', { name: 'Center selected' })
  ).toBeDisabled()

  // Clicking a node in the 2D diagram selects the same node in 3D.
  await selectList(page, 'Spine 2')
  const target = (await state(host)).selectedScreen2d!
  await selectList(page, 'Spine 2') // toggle off
  await expect.poll(async () => (await state(host)).selected).toBeNull()
  await diagram.scrollIntoViewIfNeeded()
  const box = (await diagram.boundingBox())!
  await page.mouse.click(box.x + target.x, box.y + target.y)
  await expect.poll(async () => (await state(host)).selected3d).toBe('spine-2')
  const camera2d = (await state(host)).camera2d

  // Switch repeatedly: both cameras, the selection and the data survive.
  for (let round = 0; round < 3; round += 1) {
    await page.getByLabel('3D view').check()
    await expect.poll(async () => (await state(host)).view).toBe('3d')
    await page.getByLabel('2D diagram').check()
    await expect.poll(async () => (await state(host)).view).toBe('2d')
  }
  await page.getByLabel('3D view').check()
  const back = await state(host)
  expect(back.camera.yaw).toBeCloseTo(camera3d.yaw)
  expect(back.camera.distance).toBeCloseTo(camera3d.distance)
  expect(back.camera2d).toEqual(camera2d)
  expect(back.selected).toBe('spine-2')
  expect(back.selected2d).toEqual(['spine-2'])
  expect(back.positions2d).toEqual(in2d.positions2d)
  expect(back.graphVersion).toBe(in2d.graphVersion)
  expect(errors).toEqual([])
})

test('saved view link restores camera, projection and selection and ignores bad input', async ({
  page
}) => {
  await page.goto('/vanilla/spatial/index.html')
  const host = page.locator('#spatial')
  await page.getByLabel('Perspective').check()
  await page.getByRole('button', { name: 'Side' }).click()
  await selectList(page, 'File storage')
  await page.getByRole('button', { name: 'Save view in link' }).click()
  await expect(page).toHaveURL(/#view=/)
  const saved = await state(host)
  const url = page.url()
  expect(decodeURIComponent(url).length).toBeLessThan(2400)
  expect(decodeURIComponent(url)).not.toContain('positions')

  await page.goto('/vanilla/spatial/index.html')
  await page.goto(url)
  await page.reload()
  await expect(page.locator('#status')).toContainText('Restored the saved view')
  const restored = await state(host)
  expect(restored.projection).toBe('perspective')
  expect(restored.selected).toBe('nas')
  expect(restored.camera.yaw).toBeCloseTo(saved.camera.yaw)
  expect(restored.camera.pitch).toBeCloseTo(saved.camera.pitch)
  expect(restored.camera.distance).toBeCloseTo(saved.camera.distance)
  await expect(page.getByLabel('Perspective')).toBeChecked()

  const future = encodeURIComponent(
    JSON.stringify({ format: 'graphora-spatial-view', version: 99 })
  )
  await page.goto(`/vanilla/spatial/index.html#view=${future}`)
  await page.reload()
  await expect(page.locator('#status')).toContainText(
    'Saved view ignored: Spatial view version 99 is not supported'
  )
  const kept = await state(host)
  expect(kept.selected).toBeNull()
  expect(kept.projection).toBe('orthographic')
})

test('compares measured devices and retains the unknown record across views', async ({
  page
}) => {
  await page.goto('/vanilla/spatial/index.html?fixture=height&first=elevation')
  const host = page.locator('#spatial')
  const elevation = page.getByRole('region', { name: 'Side elevation' })
  const details = page.locator('#details')
  const lower = elevation.getByRole('button', { name: 'Aster · 18 m' })
  await lower.focus()
  await lower.press('Enter')
  await expect(details).toContainText('SYS-417')
  await elevation.getByRole('button', { name: 'Cedar · 24 m' }).press('Enter')
  await expect(details).toContainText('SYS-209')
  await expect(details).toContainText('24 m')
  await page.getByLabel('3D view').check()
  await page.getByRole('button', { name: 'Top', exact: true }).click()
  const canvas = host.locator('canvas')
  await canvas.scrollIntoViewIfNeeded()
  // The view pauses while it is off screen and draws one frame later.
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      )
  )
  const box = (await canvas.boundingBox())!
  const point = (await state(host)).selectedScreen!
  // The lower device is drawn about 10 px further down. Click between both.
  const pick = () => page.mouse.click(box.x + point.x, box.y + point.y + 5)
  await pick()
  const first = (await state(host)).selected
  await pick()
  await expect
    .poll(async () => [first, (await state(host)).selected].sort())
    .toEqual(['SYS-209', 'SYS-417'])
  const list = page.getByRole('list', { name: 'Devices' })
  await list.getByRole('button', { name: 'Beacon' }).press('Enter')
  await expect(details).toContainText('SYS-583')
  await expect(details).toContainText('Not placed')
  await expect.poll(async () => (await state(host)).selected).toBe('SYS-583')
  expect((await state(host)).selectedPosition).toBeNull()
  await page.getByLabel('2D side elevation').check()
  await expect(elevation.getByRole('button')).toHaveCount(2)
  await expect(details).toContainText('SYS-583')
})
