import { expect } from '@playwright/test'

const title = 'Place a prepared subgraph with a preview'
const positions = (anchor) => [
  { id: 'relay-in-copy', position: anchor },
  { id: 'relay-out-copy', position: { x: anchor.x + 64, y: anchor.y } },
  { id: 'relay-log-copy', position: { x: anchor.x + 64, y: anchor.y + 64 } }
]
const edges = [
  {
    id: 'kit-transfer-copy',
    source: 'relay-in-copy',
    target: 'relay-out-copy'
  },
  { id: 'kit-record-copy', source: 'relay-out-copy', target: 'relay-log-copy' }
]

async function controls(page) {
  await expect(
    page.getByRole('heading', { level: 1, name: title, exact: true })
  ).toBeVisible()
  const surface = page.getByRole('region', { name: 'Relay placement canvas' })
  await expect(surface.locator('canvas')).toBeVisible()
  await page
    .getByText('Inspect IDs, geometry and history', { exact: true })
    .click()
  const readout = page.getByLabel('Placement state', { exact: true })
  const get = async () => JSON.parse(await readout.textContent())
  const button = (name) => page.getByRole('button', { name, exact: true })
  return {
    page,
    get,
    surface,
    button,
    palette: button('Preview relay kit'),
    place: button('Place kit'),
    status: page.getByRole('status', { name: 'Placement status' }),
    before: await get()
  }
}

function matchesPreview(state, anchor) {
  expect(state.preview).toMatchObject({
    state: 'ready',
    geometry: { anchor, nodes: positions(anchor), edges }
  })
  expect(state.original).toEqual({
    nodes: ['relay-in', 'relay-out', 'relay-log'],
    edges: ['kit-transfer', 'kit-record']
  })
}

function sameLive(last, first) {
  expect(last.live).toEqual(first.live)
  expect(last.version).toBe(first.version)
  expect(last.history.undoCount).toBe(first.history.undoCount)
  expect(last.focusedNodeId).toBe('gate')
}

async function dragging(palette, target, page) {
  const from = await palette.boundingBox()
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(target.x, target.y, { steps: 8 })
}

export async function checkPlacementPointer(page) {
  const { before, get, surface, palette, place, button, status } =
    await controls(page)
  const bounds = await surface.boundingBox()
  const scale = Math.min(bounds.width / 448, bounds.height / 256)
  const target = {
    x: bounds.x + bounds.width / 2 + 5 * scale,
    y: bounds.y + bounds.height / 2 - 62 * scale
  }

  await dragging(palette, target, page)
  await expect(status).toHaveText(/Preview only/)
  const during = await get()
  sameLive(during, before)
  matchesPreview(during, { x: 0, y: -64 })

  const anchorPixel = () =>
    surface.locator('canvas').evaluate((canvas) => {
      const scale = Math.min(
        canvas.clientWidth / 448,
        canvas.clientHeight / 256
      )
      const dpr = canvas.width / canvas.clientWidth
      const x = canvas.width / 2
      const y = canvas.height / 2 - 64 * scale * dpr
      return Array.from(
        canvas.getContext('2d').getImageData(Math.round(x), Math.round(y), 1, 1)
          .data
      )
    })
  await expect.poll(anchorPixel).toEqual([27, 84, 151, 255])
  await page.mouse.up()
  const dropped = await get()
  sameLive(dropped, before)
  matchesPreview(dropped, { x: 0, y: -64 })
  await expect(surface).toBeFocused()

  const box = await palette.boundingBox()
  await dragging(
    palette,
    { x: box.x + box.width + 10, y: box.y + box.height / 2 },
    page
  )
  await page.mouse.up()
  await expect(status).toHaveText('Drop cancelled outside the graph.')
  await expect(palette).toBeFocused()
  sameLive(await get(), before)

  // Release actual pointer capture while dragging, then let Chromium deliver
  // the mouseup and click over the original button.
  await palette.evaluate((element) => {
    element.addEventListener(
      'pointerdown',
      (event) => {
        element.dataset.testPointer = String(event.pointerId)
      },
      { once: true }
    )
  })
  await dragging(palette, target, page)
  await expect(status).toHaveText(/Preview only/)
  expect(
    await palette.evaluate((element) => {
      const id = Number(element.dataset.testPointer)
      if (!element.hasPointerCapture(id)) return false
      element.releasePointerCapture(id)
      return true
    })
  ).toBe(true)
  const capturedFrom = await palette.boundingBox()
  await page.mouse.move(
    capturedFrom.x + capturedFrom.width / 2,
    capturedFrom.y + capturedFrom.height / 2
  )
  await expect(status).toHaveText('Pointer placement cancelled.')
  await page.mouse.up()
  await expect(status).toHaveText('Pointer placement cancelled.')
  await expect(palette).toBeFocused()
  expect((await get()).preview).toBeNull()
  sameLive(await get(), before)
  await page.keyboard.press('Enter')
  await expect(status).toHaveText(/Preview only/)
  await expect(surface).toBeFocused()
  await page.keyboard.press('Escape')

  await dragging(palette, target, page)
  await page.mouse.up()
  await place.click()
  await expect(status).toHaveText(/Relay kit placed/)
  const placed = await get()
  expect(placed.preview).toBeNull()
  expect(placed.version).toBe(before.version + 1)
  expect(placed.focusedNodeId).toBe('gate')
  expect(placed.live.nodes).toEqual([
    ...before.live.nodes,
    ...positions({ x: 0, y: -64 })
  ])
  expect(placed.live.edges).toEqual([
    ...before.live.edges,
    ...edges.map((edge) => ({ ...edge, directed: true }))
  ])
  expect(placed.history.undoCount).toBe(1)
  await expect(palette).toBeFocused()
  await button('Undo').click()
  expect((await get()).live).toEqual(before.live)
  await expect(button('Undo')).toBeDisabled()
  await button('Redo').click()
  expect((await get()).live).toEqual(placed.live)
}

export async function checkPlacementKeyboard(page) {
  const { before, get, surface, palette, place, button, status } =
    await controls(page)

  await palette.press('Space')
  await expect(surface).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowDown')
  await expect(status).toHaveText(/fixed node occupies/)
  await expect(place).toBeDisabled()
  await page.keyboard.press('Enter')
  sameLive(await get(), before)
  await page.keyboard.press('Escape')
  await expect(palette).toBeFocused()
  await expect(status).toHaveText('Preview cancelled.')
  sameLive(await get(), before)

  await palette.press('Enter')
  await button('Simulate moving the fixed gate').click()
  await expect(status).toHaveText(
    'The graph changed. Choose a fresh grid point.'
  )
  await expect(place).toBeDisabled()
  await surface.press('Enter')
  const stale = await get()
  expect(stale.live.nodes).toHaveLength(3)
  expect(stale.history.undoCount).toBe(0)
  expect(stale.version).toBe(before.version + 1)
  await surface.press('ArrowRight')
  matchesPreview(await get(), { x: 32, y: -64 })
  await surface.press('Enter')
  const placed = await get()
  expect(placed.live.nodes).toEqual([
    ...stale.live.nodes,
    ...positions({ x: 32, y: -64 })
  ])
  expect(placed.focusedNodeId).toBe('gate')
  expect(placed.history.undoCount).toBe(1)
  await expect(palette).toBeFocused()
  await button('Undo').click()
  expect((await get()).live).toEqual(stale.live)

  const hostMove = button('Simulate moving the fixed gate')
  await hostMove.click()
  await palette.press('Enter')
  await surface.press('Enter')
  const saved = await get()
  await button('Undo').press('Enter')
  await hostMove.press('Enter')
  const occupied = await get()
  await button('Redo').press('Enter')
  await expect(status).toHaveText(/occupies this location/)
  await expect(button('Redo')).toBeFocused()
  expect(await get()).toEqual(occupied)
  await hostMove.press('Enter')
  await button('Redo').press('Enter')
  expect((await get()).live).toEqual(saved.live)
  await expect(button('Redo')).toBeDisabled()
}
