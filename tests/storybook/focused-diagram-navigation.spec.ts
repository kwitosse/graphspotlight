import { expect, test, type Locator, type Page } from '@playwright/test'

interface NavigationState {
  center: { x: number; y: number }
  zoom: number
  enabled: boolean
  space: 'idle' | 'armed' | 'panning'
  lastPan: null | {
    phase: 'started' | 'completed' | 'cancelled'
    reason?: string
  }
  selected: string[]
  nodes: { id: string; position: { x: number; y: number } }[]
}

async function fixture(page: Page) {
  await page.setViewportSize({ width: 1050, height: 680 })
  await page.goto(
    '/storybook/iframe.html?id=focused-diagram-navigation--navigate-diagram'
  )
  const surface = page.getByRole('region', { name: 'Review diagram' })
  await expect(surface.locator('canvas')).toBeVisible()
  await page.getByText('Inspect gesture state', { exact: true }).click()
  const state = async (): Promise<NavigationState> =>
    JSON.parse(await page.getByLabel('Gesture state').innerText())
  const node = async (id: string) => {
    const { center, zoom, nodes } = await state()
    const { position } = nodes.find((node) => node.id === id)!
    const canvas = (await surface.locator('canvas').boundingBox())!
    return {
      x: canvas.x + canvas.width / 2 + (position.x - center.x) * zoom,
      y: canvas.y + canvas.height / 2 + (position.y - center.y) * zoom
    }
  }
  const focus = async () => {
    await surface.scrollIntoViewIfNeeded()
    await surface.focus()
  }
  const toggle = page.getByRole('checkbox', { name: 'Diagram navigation' })
  return { surface, state, node, focus, toggle }
}

async function centerPoint(surface: Locator) {
  const box = (await surface.locator('canvas').boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + 25 }
}

test('viewer defaults drag and zoom, while focused Space latches pan for the primary press', async ({
  page
}) => {
  const { surface, state, node, toggle, focus } = await fixture(page)
  await expect(toggle).not.toBeChecked()
  await focus()
  const initial = await state()
  const first = await node('intake')
  await page.mouse.move(first.x, first.y)
  await page.mouse.down()
  await page.mouse.move(first.x + 25, first.y, { steps: 4 })
  await page.mouse.up()
  await expect
    .poll(async () => (await state()).nodes[0].position.x)
    .toBeGreaterThan(initial.nodes[0].position.x)
  expect((await state()).center).toEqual(initial.center)

  const wheelPoint = await centerPoint(surface)
  await page.mouse.move(wheelPoint.x, wheelPoint.y)
  await page.mouse.wheel(0, -80)
  await expect
    .poll(async () => (await state()).zoom)
    .toBeGreaterThan(initial.zoom)

  await toggle.check()
  await focus()
  const before = await state()
  const review = await node('review')
  await page.keyboard.down('Space')
  await expect.poll(async () => (await state()).space).toBe('armed')
  await page.mouse.move(review.x, review.y)
  await page.mouse.down()
  await page.mouse.move(review.x + 34, review.y + 14, { steps: 4 })
  await expect.poll(async () => (await state()).lastPan?.phase).toBe('started')
  await page.keyboard.up('Space')
  await expect.poll(async () => (await state()).space).toBe('panning')
  await page.mouse.move(review.x + 57, review.y + 21, { steps: 3 })
  await page.mouse.up()
  await expect
    .poll(async () => (await state()).lastPan?.phase)
    .toBe('completed')
  const panned = await state()
  expect(panned.center.x).toBeCloseTo(before.center.x - 57 / before.zoom)
  expect(panned.center.y).toBeCloseTo(before.center.y - 21 / before.zoom)
  expect(panned.nodes).toEqual(before.nodes)
  expect(panned.selected).toEqual(before.selected)

  const a = await node('intake'),
    b = await node('review')
  await page.keyboard.down('Shift')
  await page.mouse.move(a.x - 33, a.y - 38)
  await page.mouse.down()
  await page.mouse.move(b.x + 30, b.y + 35, { steps: 5 })
  await page.mouse.up()
  await page.keyboard.up('Shift')
  await expect
    .poll(async () => [...(await state()).selected].sort())
    .toEqual(['intake', 'review'])
})

test('focused wheel uses both pan axes and modifier zoom while editable and scrollable content stay native', async ({
  page
}) => {
  const { surface, state, toggle, focus } = await fixture(page)
  await toggle.check()
  await focus()
  const before = await state()
  const position = await centerPoint(surface)
  await page.mouse.move(position.x, position.y)
  await page.mouse.wheel(36, 47)
  await expect
    .poll(async () => (await state()).center)
    .toEqual({
      x: before.center.x + 36 / before.zoom,
      y: before.center.y + 47 / before.zoom
    })
  expect((await state()).zoom).toEqual(before.zoom)

  await surface.locator('canvas').dispatchEvent('wheel', {
    ctrlKey: true,
    deltaY: -120,
    clientX: position.x,
    clientY: position.y,
    bubbles: true,
    cancelable: true
  })
  await expect
    .poll(async () => (await state()).zoom)
    .toBeGreaterThan(before.zoom)

  const pinchZoom = (await state()).zoom
  await surface.locator('canvas').dispatchEvent('wheel', {
    metaKey: true,
    deltaY: 120,
    clientX: position.x,
    clientY: position.y,
    bubbles: true,
    cancelable: true
  })
  await expect.poll(async () => (await state()).zoom).toBeLessThan(pinchZoom)

  const note = page.getByRole('textbox', { name: 'Review note' })
  await note.focus()
  await page.keyboard.type('needs review')
  await expect(note).toHaveValue('needs review')
  expect((await state()).space).toBe('idle')

  const pane = page.getByRole('region', { name: 'Review history' })
  const beforeNative = await state()
  await pane.hover()
  await page.mouse.wheel(0, 120)
  await expect
    .poll(() => pane.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(0)
  expect((await state()).center).toEqual(beforeNative.center)
  expect((await state()).zoom).toBe(beforeNative.zoom)

  await toggle.focus()
  await surface.scrollIntoViewIfNeeded()
  const outer = await page.evaluate(() => scrollY)
  const unfocusedPosition = await centerPoint(surface)
  await page.mouse.move(unfocusedPosition.x, unfocusedPosition.y)
  await page.mouse.wheel(0, 110)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(outer)
  expect((await state()).center).toEqual(beforeNative.center)
  expect((await state()).zoom).toBe(beforeNative.zoom)
})

test('Escape, pointer cancellation and blur clear a Space-pan without taking IME keystrokes', async ({
  page
}) => {
  const { surface, state, node, toggle, focus } = await fixture(page)
  await toggle.check()
  await focus()
  const compose = () =>
    surface.dispatchEvent('compositionstart', { bubbles: true })
  await compose()
  await surface.dispatchEvent('keydown', {
    key: ' ',
    isComposing: true,
    bubbles: true,
    cancelable: true
  })
  expect((await state()).space).toBe('idle')
  await surface.dispatchEvent('compositionend', { bubbles: true })
  const begin = async () => {
    await focus()
    const a = await node('intake')
    await page.keyboard.down('Space')
    await page.mouse.move(a.x, a.y)
    await page.mouse.down()
    await page.mouse.move(a.x + 18, a.y + 11, { steps: 3 })
    await expect
      .poll(async () => (await state()).lastPan?.phase)
      .toBe('started')
  }
  await begin()
  await page.keyboard.press('Escape')
  await expect
    .poll(async () => (await state()).lastPan)
    .toEqual({ phase: 'cancelled', reason: 'space-pan-escape' })
  await page.mouse.up()
  await page.keyboard.up('Space')
  expect((await state()).space).toBe('idle')

  // Learn the real captured mouse pointer id before dispatching a browser-shaped cancellation.
  const id = await surface.evaluate((element) => {
    element.addEventListener(
      'pointerdown',
      (event) => {
        element.dataset.testPointer = String(event.pointerId)
      },
      { once: true }
    )
    return 'testPointer'
  })
  await begin()
  const pointerId = await surface.evaluate(
    (element, property) => Number(element.dataset[property]),
    id
  )
  await surface.dispatchEvent('pointercancel', {
    pointerId,
    pointerType: 'mouse',
    bubbles: true
  })
  await expect
    .poll(async () => (await state()).lastPan?.phase)
    .toBe('cancelled')
  await page.mouse.up()
  await page.keyboard.up('Space')

  await begin()
  await page.getByRole('textbox', { name: 'Review note' }).focus()
  await expect
    .poll(async () => (await state()).lastPan)
    .toEqual({ phase: 'cancelled', reason: 'focus-lost' })
  await page.mouse.up()
  await page.keyboard.up('Space')
  expect((await state()).space).toBe('idle')
})
