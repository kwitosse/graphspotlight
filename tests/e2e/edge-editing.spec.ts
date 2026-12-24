import { expect, test, type Page } from '@playwright/test'

type Point = { x: number; y: number }

async function open(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/vanilla/edge-editing/')
  await expect(page.locator('#graph canvas').first()).toBeVisible()
  return errors
}

async function enableEditing(page: Page) {
  await page.getByRole('button', { name: 'Turn on edit mode' }).click()
  await expect(page.locator('#mode')).toHaveAttribute('aria-pressed', 'true')
  await expect
    .poll(() =>
      page.evaluate(() => window.__GRAPHORA_EDITING__!.ports().length)
    )
    .toBeGreaterThan(0)
  // Drags need the whole graph inside the viewport, whatever the fonts.
  await page
    .locator('#graph')
    .evaluate((graph) => graph.scrollIntoView({ block: 'nearest' }))
}

/** Page coordinates of a port handle from the last overlay draw. */
async function port(
  page: Page,
  nodeId: string,
  portId: string
): Promise<Point> {
  const box = (await page.locator('#graph canvas').first().boundingBox())!
  const handle = await page.evaluate(
    ([node, id]) =>
      window
        .__GRAPHORA_EDITING__!.ports()
        .find((item) => String(item.nodeId) === node && item.portId === id),
    [nodeId, portId]
  )
  if (!handle) throw new Error(`Port ${nodeId}.${portId} is not drawn`)
  return { x: box.x + handle.point.x, y: box.y + handle.point.y }
}

async function endpoint(page: Page, edgeId: string, end: 'source' | 'target') {
  const box = (await page.locator('#graph canvas').first().boundingBox())!
  await expect
    .poll(() =>
      page.evaluate(
        ([edge, which]) =>
          window
            .__GRAPHORA_EDITING__!.endpoints()
            .some((item) => String(item.edgeId) === edge && item.end === which),
        [edgeId, end]
      )
    )
    .toBe(true)
  const handle = await page.evaluate(
    ([edge, which]) =>
      window
        .__GRAPHORA_EDITING__!.endpoints()
        .find((item) => String(item.edgeId) === edge && item.end === which)!,
    [edgeId, end]
  )
  return { x: box.x + handle.point.x, y: box.y + handle.point.y }
}

async function drag(page: Page, from: Point, to: Point, release = true) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 })
  await page.mouse.move(to.x, to.y, { steps: 4 })
  if (release) await page.mouse.up()
}

async function nodePoint(page: Page, id: string): Promise<Point> {
  const box = (await page.locator('#graph canvas').first().boundingBox())!
  const center = await page.evaluate(
    (id) => window.__GRAPHORA_EDITING__!.nodeScreen(id)!,
    id
  )
  return { x: box.x + center.x, y: box.y + center.y }
}

const edges = (page: Page) =>
  page.evaluate(() => window.__GRAPHORA_EDITING__!.edges())

test('reconnects a selected edge end to another port in the browser', async ({
  page
}) => {
  const errors = await open(page)
  await enableEditing(page)
  // Select the edge with a real click on its middle.
  const lan1 = await port(page, 'router', 'lan1')
  const switchIn = await port(page, 'switch', 'in')
  await page.mouse.click((lan1.x + switchIn.x) / 2, (lan1.y + switchIn.y) / 2)
  const before = await page.evaluate(() =>
    window.__GRAPHORA_EDITING__!.version()
  )
  const nodeBefore = await page.evaluate(() =>
    JSON.stringify(window.__GRAPHORA_EDITING__!.edges())
  )
  // Moving the target to the firewall uplink is valid (multiple inputs).
  await drag(
    page,
    await endpoint(page, 'router-switch', 'target'),
    await port(page, 'firewall', 'in'),
    false
  )
  await expect(page.locator('#status')).toContainText(
    'Release to connect to firewall.in'
  )
  await page.mouse.up()
  await expect(page.locator('#status')).toHaveText('Reconnected router-switch.')
  expect(
    (await edges(page)).find((edge) => edge.id === 'router-switch')
  ).toEqual({
    id: 'router-switch',
    source: 'router',
    target: 'firewall',
    sourcePort: 'lan1',
    targetPort: 'in'
  })
  // Exactly one atomic batch, and the list and JSON export agree.
  expect(
    await page.evaluate(() => window.__GRAPHORA_EDITING__!.version())
  ).toBe(before + 1)
  expect(nodeBefore).not.toEqual(
    await page.evaluate(() =>
      JSON.stringify(window.__GRAPHORA_EDITING__!.edges())
    )
  )
  await expect(
    page.locator('#edges [data-edge-id="router-switch"]')
  ).toHaveText('router-switch: router.lan1 → firewall.in')
  await page.getByRole('button', { name: 'Export JSON' }).click()
  await expect(page.locator('#json')).toContainText(
    '"target":"firewall","id":"router-switch","directed":true,"attributes":{"sourcePort":"lan1","targetPort":"in"}'
  )

  // The edge follows its port when the firewall node is dragged afterwards.
  const firewallIn = await port(page, 'firewall', 'in')
  const center = { x: firewallIn.x + 30, y: firewallIn.y }
  await drag(page, center, { x: center.x, y: center.y + 60 })
  await expect
    .poll(async () => (await port(page, 'firewall', 'in')).y)
    .toBeGreaterThan(firewallIn.y + 40)
  expect(errors).toEqual([])
})

test('rejects invalid drops and cancels without mutating the graph', async ({
  page
}) => {
  const errors = await open(page)
  await enableEditing(page)
  await page.evaluate(() =>
    window.__GRAPHORA_EDITING__!.selectEdge('switch-server')
  )
  const snapshot = await edges(page)
  const version = await page.evaluate(() =>
    window.__GRAPHORA_EDITING__!.version()
  )

  // Output port on the wrong side of a directed edge.
  await drag(
    page,
    await endpoint(page, 'switch-server', 'target'),
    await port(page, 'firewall', 'out'),
    false
  )
  await expect(page.locator('#status')).toContainText('Not allowed')
  await page.mouse.up()
  await expect(page.locator('#status')).toContainText('Nothing changed')

  // The router WAN port already has its single allowed connection.
  await drag(
    page,
    await endpoint(page, 'switch-server', 'target'),
    await port(page, 'router', 'wan')
  )
  await expect(page.locator('#status')).toContainText('at most 1')

  // Escape cancels mid-drag.
  await drag(
    page,
    await endpoint(page, 'switch-server', 'target'),
    await port(page, 'firewall', 'in'),
    false
  )
  await page.keyboard.press('Escape')
  await expect(page.locator('#status')).toHaveText(
    'Drag cancelled. Nothing changed.'
  )
  await page.mouse.up()

  // Releasing on empty canvas is a cancel as well.
  const box = (await page.locator('#graph canvas').first().boundingBox())!
  await drag(page, await endpoint(page, 'switch-server', 'target'), {
    x: box.x + 12,
    y: box.y + box.height - 12
  })
  expect(await edges(page)).toEqual(snapshot)
  expect(
    await page.evaluate(() => window.__GRAPHORA_EDITING__!.version())
  ).toBe(version)
  expect(await page.evaluate(() => window.__GRAPHORA_EDITING__!.state)).toEqual(
    {
      status: 'idle'
    }
  )
  expect(errors).toEqual([])
})

test('creates an edge from a port, deletes it, and keeps viewer mode default', async ({
  page
}) => {
  const errors = await open(page)
  // Viewer mode: no handles and port drags do nothing special.
  expect(
    await page.evaluate(() => window.__GRAPHORA_EDITING__!.ports())
  ).toEqual([])
  await enableEditing(page)
  await drag(
    page,
    await port(page, 'firewall', 'out'),
    await port(page, 'server', 'in')
  )
  // The server uplink accepts one connection and is taken.
  await expect(page.locator('#status')).toContainText('at most 1')
  await drag(
    page,
    await port(page, 'firewall', 'mgmt'),
    await port(page, 'switch', 'mgmt')
  )
  await expect(page.locator('#status')).toContainText('Created')
  const created = (await edges(page)).find(
    (edge) => edge.source === 'firewall' && edge.target === 'switch'
  )
  expect(created).toBeDefined()
  await expect(page.locator('#edges')).toContainText(
    'firewall.mgmt → switch.mgmt'
  )

  await page.evaluate(
    (id) => window.__GRAPHORA_EDITING__!.selectEdge(id),
    created!.id
  )
  await page.locator('#graph').focus()
  await page.keyboard.press('Delete')
  await expect(page.locator('#status')).toHaveText(`Deleted ${created!.id}.`)
  expect((await edges(page)).some((edge) => edge.id === created!.id)).toBe(
    false
  )

  // Turning edit mode off removes handles but edges stay on their ports.
  await page.getByRole('button', { name: 'Turn off edit mode' }).click()
  expect(
    await page.evaluate(() => window.__GRAPHORA_EDITING__!.ports())
  ).toEqual([])
  expect(errors).toEqual([])
})

test('shift-drag starts an undoable connection from a portless node body', async ({
  page
}) => {
  const errors = await open(page)
  await enableEditing(page)
  const position = await page.evaluate(
    () => window.__GRAPHORA_EDITING__!.node('monitor')!.position
  )
  const from = await nodePoint(page, 'monitor')
  const target = await port(page, 'firewall', 'mgmt')
  await page.keyboard.down('Shift')
  try {
    await drag(page, from, target)
  } finally {
    await page.keyboard.up('Shift')
  }
  await expect(page.locator('#status')).toContainText('Created')
  expect(await edges(page)).toContainEqual(
    expect.objectContaining({
      source: 'monitor',
      target: 'firewall',
      sourcePort: null,
      targetPort: 'mgmt'
    })
  )
  expect(
    await page.evaluate(
      () => window.__GRAPHORA_EDITING__!.node('monitor')!.position
    )
  ).toEqual(position)
  await page.getByRole('button', { name: /^Undo/ }).click()
  expect(
    (await edges(page)).some(
      (edge) => edge.source === 'monitor' && edge.target === 'firewall'
    )
  ).toBe(false)
  expect(errors).toEqual([])
})

test('undoes and redoes connection edits and node moves as single steps', async ({
  page
}) => {
  const errors = await open(page)
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled()
  await enableEditing(page)
  const original = await edges(page)
  await page.evaluate(() =>
    window.__GRAPHORA_EDITING__!.selectEdge('router-switch')
  )
  await drag(
    page,
    await endpoint(page, 'router-switch', 'target'),
    await port(page, 'firewall', 'in')
  )
  await expect(page.locator('#status')).toHaveText('Reconnected router-switch.')
  const reconnected = await edges(page)

  await page.getByRole('button', { name: 'Undo: Reconnect connection' }).click()
  await expect(page.locator('#status')).toHaveText(
    'Undid: Reconnect connection.'
  )
  expect(await edges(page)).toEqual(
    expect.arrayContaining(
      original.map((edge) => expect.objectContaining(edge))
    )
  )
  await expect(
    page.locator('#edges [data-edge-id="router-switch"]')
  ).toHaveText('router-switch: router.lan1 → switch.in')
  await page.locator('#graph').focus()
  await page.keyboard.press('Control+Shift+Z')
  await expect(page.locator('#status')).toHaveText(
    'Redid: Reconnect connection.'
  )
  expect(
    (await edges(page)).find((edge) => edge.id === 'router-switch')
  ).toEqual(reconnected.find((edge) => edge.id === 'router-switch'))

  // A whole node drag is one step.
  const before = await port(page, 'server', 'in')
  await drag(
    page,
    { x: before.x + 30, y: before.y },
    { x: before.x + 30, y: before.y + 80 }
  )
  await expect
    .poll(async () => (await port(page, 'server', 'in')).y)
    .toBeGreaterThan(before.y + 60)
  await expect(
    page.getByRole('button', { name: 'Undo: Move node' })
  ).toBeEnabled()
  const versions = await page.evaluate(() =>
    window.__GRAPHORA_EDITING__!.history()
  )
  await page.locator('#graph').focus()
  await page.keyboard.press('Control+Z')
  await expect(page.locator('#status')).toHaveText('Undid: Move node.')
  await expect
    .poll(() =>
      page.evaluate(() => window.__GRAPHORA_EDITING__!.node('server')!.position)
    )
    .toEqual({ x: 360, y: 0 })
  expect(
    (await page.evaluate(() => window.__GRAPHORA_EDITING__!.history()))
      .undoCount
  ).toBe(versions.undoCount - 1)
  expect(errors).toEqual([])
})

test('duplicates a subgraph with fresh ids and snaps dropped nodes to the grid', async ({
  page
}) => {
  const errors = await open(page)
  // Ports are only drawn in edit mode.
  const router = (await port(page, 'router', 'wan').catch(() => null)) ?? null
  expect(router).toBeNull()
  await enableEditing(page)
  await page.evaluate(() =>
    window.__GRAPHORA_EDITING__!.selectNodes(['router', 'switch'])
  )
  await page.locator('#graph').focus()
  await page.keyboard.press('Control+D')
  await expect(page.locator('#status')).toHaveText(
    'Pasted router-copy, switch-copy.'
  )
  const copied = (await edges(page)).find(
    (edge) => edge.id === 'router-switch-copy'
  )
  expect(copied).toEqual({
    id: 'router-switch-copy',
    source: 'router-copy',
    target: 'switch-copy',
    sourcePort: 'lan1',
    targetPort: 'in'
  })
  // Edges leaving the selection are not copied.
  expect(
    (await edges(page)).filter((edge) => edge.id.endsWith('-copy'))
  ).toHaveLength(1)
  await expect(page.getByRole('button', { name: 'Undo: Paste' })).toBeEnabled()
  await page.keyboard.press('Control+Z')
  expect(
    await page.evaluate(() => window.__GRAPHORA_EDITING__!.node('router-copy'))
  ).toBeNull()

  // Snap on drop: the dragged node lands on a 20px world grid, one undo step.
  await page.getByLabel('Snap to grid').check()
  const serverIn = await port(page, 'server', 'in')
  await drag(
    page,
    { x: serverIn.x + 30, y: serverIn.y },
    { x: serverIn.x + 37, y: serverIn.y + 53 }
  )
  await expect
    .poll(() =>
      page.evaluate(() => window.__GRAPHORA_EDITING__!.node('server')!.position)
    )
    .not.toEqual({ x: 360, y: 0 })
  const position = (await page.evaluate(
    () => window.__GRAPHORA_EDITING__!.node('server')!.position
  ))!
  expect(position.x % 20).toBe(0)
  expect(position.y % 20).toBe(0)
  await page.locator('#graph').focus()
  await page.keyboard.press('Control+Z')
  await expect
    .poll(() =>
      page.evaluate(() => window.__GRAPHORA_EDITING__!.node('server')!.position)
    )
    .toEqual({ x: 360, y: 0 })
  expect(errors).toEqual([])
})

async function toolHandle(
  page: Page,
  kind: 'resize' | 'bend' | 'bend-add',
  id: string,
  index?: number
): Promise<Point> {
  const box = (await page.locator('#graph canvas').first().boundingBox())!
  await expect
    .poll(() =>
      page.evaluate(
        ([k, i, n]) =>
          window
            .__GRAPHORA_EDITING__!.toolHandles()
            .some(
              (h) =>
                h.kind === k &&
                String(h.id) === i &&
                (n === null || h.index === n)
            ),
        [kind, id, index ?? null] as const
      )
    )
    .toBe(true)
  const handle = await page.evaluate(
    ([k, i, n]) =>
      window
        .__GRAPHORA_EDITING__!.toolHandles()
        .find(
          (h) =>
            h.kind === k && String(h.id) === i && (n === null || h.index === n)
        )!,
    [kind, id, index ?? null] as const
  )
  return { x: box.x + handle.point.x, y: box.y + handle.point.y }
}

test('resizes nodes, edits bends and labels, and adds nodes from the palette', async ({
  page
}) => {
  const errors = await open(page)
  await enableEditing(page)
  const info = (id: string) =>
    page.evaluate((n) => window.__GRAPHORA_EDITING__!.nodeInfo(n), id)
  const edge = (id: string) =>
    page.evaluate((e) => window.__GRAPHORA_EDITING__!.edge(e), id)

  // Resize: drag the corner of the selected Server node outward.
  await page.locator('#mode').focus()
  await page.evaluate(() =>
    window.__GRAPHORA_EDITING__!.selectNodes(['server'])
  )
  const corner = await toolHandle(page, 'resize', 'server')
  await drag(page, corner, { x: corner.x + 20, y: corner.y + 20 })
  await expect(page.locator('#status')).toHaveText('Resized server.')
  expect(await info('server')).toMatchObject({
    attributes: { 'graphora:style': { radius: 50 } }
  })
  await expect(page.locator('#graph')).toBeFocused()
  await page.keyboard.press('Control+Z')
  await expect
    .poll(async () => (await info('server'))!.attributes)
    .not.toHaveProperty('graphora:style')

  // Bends: drag the midpoint of the selected edge to add one, move it, then
  // remove it with a double-click. Escape restores during a drag.
  await page.evaluate(() =>
    window.__GRAPHORA_EDITING__!.selectEdge('isp-router')
  )
  const middle = await toolHandle(page, 'bend-add', 'isp-router', 0)
  await drag(page, middle, { x: middle.x, y: middle.y - 60 })
  await expect(page.locator('#status')).toHaveText(
    'Added a bend to isp-router.'
  )
  const [bend] = (await edge('isp-router'))!.bends
  expect(bend.y).toBeLessThan(-40)
  // Escape mid-drag restores the bend.
  const elbow = await toolHandle(page, 'bend', 'isp-router', 0)
  await drag(page, elbow, { x: elbow.x + 30, y: elbow.y }, false)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  expect((await edge('isp-router'))!.bends).toEqual([bend])
  await drag(page, elbow, { x: elbow.x + 30, y: elbow.y })
  await expect(page.locator('#status')).toHaveText(
    'Moved a bend of isp-router.'
  )
  expect((await edge('isp-router'))!.bends[0].x).toBeCloseTo(bend.x + 30, 0)
  const moved = await toolHandle(page, 'bend', 'isp-router', 0)
  await page.mouse.dblclick(moved.x, moved.y)
  await expect(page.locator('#status')).toHaveText(
    'Removed a bend from isp-router.'
  )
  expect((await edge('isp-router'))!.bends).toEqual([])
  // Three bend steps undo one by one.
  await page.locator('#graph').focus()
  await page.keyboard.press('Control+Z')
  expect((await edge('isp-router'))!.bends).toHaveLength(1)

  // Label: double-click the Firewall node and type a new name.
  await page.evaluate(() => window.__GRAPHORA_EDITING__!.selectNodes([]))
  const firewall = await nodePoint(page, 'firewall')
  await page.mouse.dblclick(firewall.x, firewall.y)
  const input = page.getByRole('textbox', { name: 'Node label for firewall' })
  await expect(input).toBeFocused()
  await input.fill('Edge firewall')
  await input.press('Enter')
  await expect(page.locator('#status')).toHaveText('Renamed firewall.')
  expect((await info('firewall'))!.label).toBe('Edge firewall')
  // Escape keeps the old label.
  await expect(input).toHaveCount(0)
  const renamedFirewall = await nodePoint(page, 'firewall')
  await page.mouse.dblclick(renamedFirewall.x, renamedFirewall.y)
  await input.fill('Discard me')
  await input.press('Escape')
  expect((await info('firewall'))!.label).toBe('Edge firewall')

  // Palette: drag a Switch onto empty canvas; dropping outside adds nothing.
  const box = (await page.locator('#graph canvas').first().boundingBox())!
  const item = page.locator('#palette [data-graphora-palette-item="switch"]')
  const itemBox = (await item.boundingBox())!
  const from = { x: itemBox.x + 10, y: itemBox.y + 10 }
  await drag(page, from, { x: box.x + box.width - 60, y: box.y + 40 })
  await expect(page.locator('#status')).toHaveText('Added switch-2.')
  expect(await info('switch-2')).toMatchObject({ label: 'Switch' })
  await drag(page, from, { x: from.x, y: from.y - 40 })
  await expect(page.locator('#status')).toContainText('Nothing changed')
  expect(await info('switch-3')).toBeNull()
  // The new node has ports and can be connected right away.
  await drag(
    page,
    await port(page, 'switch-2', 'mgmt'),
    await port(page, 'firewall', 'mgmt')
  )
  await expect(page.locator('#status')).toContainText('Created')
  expect(errors).toEqual([])
})

test('resizes at the pointer when the page scales the graph', async ({
  page
}) => {
  await open(page)
  await enableEditing(page)
  await page.locator('#mode').focus()
  await page.evaluate(() =>
    window.__GRAPHORA_EDITING__!.selectNodes(['server'])
  )
  await toolHandle(page, 'resize', 'server')
  const scale = 0.5
  await page.locator('#graph').evaluate((host, factor) => {
    host.style.transformOrigin = '0 0'
    host.style.transform = `scale(${factor})`
  }, scale)
  const canvas = page.locator('#graph canvas').first()
  const box = (await canvas.boundingBox())!
  const { point } = await page.evaluate(() =>
    window
      .__GRAPHORA_EDITING__!.toolHandles()
      .find((h) => h.kind === 'resize' && h.id === 'server')!
  )
  const corner = { x: box.x + point.x * scale, y: box.y + point.y * scale }
  await drag(page, corner, { x: corner.x + 10, y: corner.y + 10 })
  await expect(page.locator('#status')).toHaveText('Resized server.')
  // 10 px on the page are 20 px in the graph, as in the unscaled test above.
  expect(
    await page.evaluate(() => window.__GRAPHORA_EDITING__!.nodeInfo('server'))
  ).toMatchObject({ attributes: { 'graphora:style': { radius: 50 } } })
})
