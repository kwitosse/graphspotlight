import { expect, test } from '@playwright/test'

test('DOM input ownership defers live refresh, preserves drag and passes overlay wheel', async ({
  page
}) => {
  await page.goto(
    '/storybook/iframe.html?id=dom-source-ownership--handle-refresh&viewMode=story'
  )
  const report = page.getByRole('status')
  const surface = page.getByRole('region', {
    name: 'DOM input ownership graph'
  })
  const action = (name: string) => page.getByRole('button', { name }).click()
  const data = async () => JSON.parse((await report.textContent()) ?? '{}')
  await action('Read overlay input policy')
  expect(await data()).toMatchObject({
    targetPolicy: { pointer: false, wheel: true }
  })
  const before = await data()
  const bounds = await surface.boundingBox()
  if (!bounds) throw new Error('The graph surface is not visible.')
  const nodeX = bounds.x + before.screenPoint.x
  const nodeY = bounds.y + before.screenPoint.y
  await page.mouse.move(nodeX, nodeY)
  await page.mouse.down()
  await expect(surface).toBeFocused()
  await page.mouse.move(nodeX + 50, nodeY + 15, { steps: 5 })
  await page.keyboard.press('u')
  await expect(report).toContainText('"updateResult": "deferred"')
  expect(await data()).toMatchObject({ label: 'Gateway', dragging: 'gateway' })
  await page.mouse.move(nodeX + 65, nodeY + 20)
  await page.mouse.up()
  await expect(report).toContainText('"label": "Gateway r1"')
  const after = await data()
  expect(after.position.x).toBeCloseTo(before.position.x + 65, 0)
  expect(after.position.y).toBeCloseTo(before.position.y + 20, 0)

  const overlay = page.getByRole('button', { name: 'Overlay control' })
  await overlay.click()
  await expect(report).toContainText('"activity": "overlay activation"')
  await expect(overlay).toBeFocused()
  await page.keyboard.press('Escape')
  expect(await data()).toMatchObject({ escapeOwnedByGraph: false })
  await overlay.hover()
  await page.mouse.wheel(0, -100)
  await expect.poll(async () => (await data()).viewport.zoom).toBeGreaterThan(1)

  await action('Reset the camera')
  await expect.poll(async () => (await data()).viewport.zoom).toBe(1)
  await surface
    .locator('canvas')
    .first()
    .dblclick({
      position: { x: bounds.width / 2, y: bounds.height - 45 }
    })
  await expect
    .poll(async () => (await data()).zoomPhases.at(-1))
    .toMatchObject({ phase: 'completed', zoom: 1.5 })

  const canvas = surface.locator('canvas').first()
  const panPoint = { x: bounds.width / 2 + 110, y: bounds.height - 45 }
  await canvas.hover({ position: panPoint })
  const panBounds = await canvas.boundingBox()
  if (!panBounds) throw new Error('The canvas is not visible.')
  await page.mouse.down({ button: 'middle' })
  await expect(surface).toBeFocused()
  await page.mouse.move(
    panBounds.x + panPoint.x + 40,
    panBounds.y + panPoint.y - 5,
    { steps: 4 }
  )
  await expect(surface).toHaveCSS('cursor', 'grabbing')
  await expect(report).toContainText('"panPhase": "started"')
  await page.keyboard.press('Escape')
  expect(await data()).toMatchObject({ escapeOwnedByGraph: true })
  const pointer = Number((await data()).activity.replace('capture ', ''))
  expect(Number.isSafeInteger(pointer)).toBe(true)
  await surface.evaluate(
    (element, id) => element.releasePointerCapture(id),
    pointer
  )
  await page.mouse.move(
    panBounds.x + panPoint.x + 42,
    panBounds.y + panPoint.y - 5
  )
  await expect(report).toContainText('"panEnded": "lost-pointer-capture"')
  await expect(report).toContainText('"panPhase": "cancelled"')
  await expect(surface).not.toHaveCSS('cursor', 'grabbing')
  await page.mouse.up({ button: 'middle' })

  await action('Reset the camera')
  await surface.scrollIntoViewIfNeeded()
  const currentBounds = await surface.boundingBox()
  if (!currentBounds) throw new Error('The graph surface is not visible.')
  const current = await data()
  await page.mouse.move(
    currentBounds.x + current.screenPoint.x,
    currentBounds.y + current.screenPoint.y
  )
  // Select the same target for the keyboard menu and wait for its painted style.
  await page.mouse.click(
    currentBounds.x + current.screenPoint.x,
    currentBounds.y + current.screenPoint.y
  )
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      })
  )
  await page.mouse.click(
    currentBounds.x + current.screenPoint.x,
    currentBounds.y + current.screenPoint.y,
    { button: 'right' }
  )
  expect((await data()).contextMenu).toMatchObject({
    type: 'node:context-menu',
    trigger: 'pointer',
    anchor: {
      type: 'node',
      bounds: { left: expect.any(Number), right: expect.any(Number) }
    }
  })
  const tooltipAnchor = (await data()).tooltipAnchor
  expect(tooltipAnchor).toEqual((await data()).contextMenu.anchor)
  await surface.press('Shift+F10')
  expect((await data()).contextMenu).toMatchObject({
    trigger: 'keyboard',
    anchor: tooltipAnchor
  })
  const center = (await data()).viewport.center
  await page.mouse.down({ button: 'right' })
  await page.mouse.move(
    currentBounds.x + current.screenPoint.x + 45,
    currentBounds.y + current.screenPoint.y,
    { steps: 4 }
  )
  await page.mouse.up({ button: 'right' })
  expect((await data()).viewport.center.x).toBeCloseTo(center.x - 45)
  expect((await data()).contextMenu?.trigger).toBe('keyboard')

  await expect.poll(async () => (await data()).edgeAnchor?.type).toBe('edge')
  expect((await data()).edgeAnchorStatus).toBe('visible')
  const edgeAnchor = (await data()).edgeAnchor
  expect((await data()).legacyEdgeAnchor).toEqual(edgeAnchor)
  await page.mouse.click(
    currentBounds.x + edgeAnchor.midpoint.x,
    currentBounds.y + edgeAnchor.midpoint.y,
    { button: 'right' }
  )
  expect((await data()).contextMenu).toMatchObject({
    type: 'edge:context-menu',
    trigger: 'pointer',
    nativeType: 'contextmenu',
    anchor: edgeAnchor
  })

  await action('Use native menu timing')
  await surface.scrollIntoViewIfNeeded()
  const nativeBounds = await surface.boundingBox()
  if (!nativeBounds) throw new Error('The graph surface is not visible.')
  await page.evaluate(() => {
    document.addEventListener('contextmenu', (event) => {
      document.body.dataset.menuPrevented = String(event.defaultPrevented)
    })
  })
  await page.mouse.click(
    nativeBounds.x + nativeBounds.width / 2,
    nativeBounds.y + nativeBounds.height - 45,
    { button: 'right' }
  )
  await expect(page.locator('body')).toHaveAttribute(
    'data-menu-prevented',
    'false'
  )
  expect((await data()).contextMenu.type).toBe('edge:context-menu')
  const nativeTarget = (await data()).screenPoint
  await page.mouse.click(
    nativeBounds.x + nativeTarget.x,
    nativeBounds.y + nativeTarget.y,
    {
      button: 'right'
    }
  )
  await expect(page.locator('body')).toHaveAttribute(
    'data-menu-prevented',
    'true'
  )
  expect((await data()).contextMenu.type).toBe('node:context-menu')

  await action('Toggle edge paint')
  await expect.poll(async () => (await data()).edgeAnchorStatus).toBe('hidden')
  expect((await data()).edgeAnchor).toBeUndefined()
  expect((await data()).legacyEdgeAnchor).toBeUndefined()
  await action('Toggle edge paint')
  await expect.poll(async () => (await data()).edgeAnchorStatus).toBe('visible')
  expect((await data()).edgeAnchor?.type).toBe('edge')

  await action('Replace the graph')
  expect(await data()).toMatchObject({
    updateResult: 'applied',
    position: { x: -75, y: 0 }
  })
  await action('Detach input')
  await action('Refresh and preserve')
  expect(await data()).toMatchObject({ updateResult: 'disposed' })
})
