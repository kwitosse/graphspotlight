/* global URL, console, document, process, scrollTo, scrollY, window */
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { chromium, expect } from '@playwright/test'

const root = fileURLToPath(new URL('..', import.meta.url))
const consumer = process.argv[2]
const settings = consumer
  ? { resolveDir: path.resolve(consumer), alias: {} }
  : {
      resolveDir: root,
      alias: {
        '@graphspotlight/engine/internal': path.join(
          root,
          'packages/engine/dist/internal.js'
        ),
        '@graphspotlight/interactions/internal': path.join(
          root,
          'packages/interactions/dist/internal.js'
        ),
        '@graphspotlight/renderer/internal': path.join(
          root,
          'packages/renderer/dist/internal.js'
        ),
        '@graphspotlight/layouts/runtime': path.join(
          root,
          'packages/layouts/dist/runtime.js'
        ),
        ...Object.fromEntries(
          [
            'core',
            'editing',
            'engine',
            'interactions',
            'layouts',
            'renderer'
          ].map((name) => [
            '@graphspotlight/' + name,
            path.join(root, 'packages', name, 'dist/index.js')
          ])
        )
      }
    }

const fixture = `
import { createGraphEngine, installGraphExtension } from '@graphspotlight/engine'
import { createEdgeEditing } from '@graphspotlight/editing'
import { CanvasGraphRenderer, worldToScreen } from '@graphspotlight/renderer'
import { attachGraphInput } from '@graphspotlight/interactions'

window.samples = {}
for (const id of ['first', 'second', 'optOut', 'unfocusable']) {
  const surface = document.getElementById(id)
  const graph = {
    nodes: [
      { id: 'a', position: { x: -100, y: 0 } },
      { id: 'b', position: { x: 100, y: 0 } }
    ],
    edges: [{ id: 'ab', source: 'a', target: 'b' }]
  }
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({ graph, renderer })
  const clicks = [], drags = [], regions = [], sourceEvents = []
  const editingEvents = []
  let editingHandle
  let renderOnLoad = false
  engine.on('graph:loaded', (event) => {
    sourceEvents.push(['load', engine.store.getNode('b')?.label ?? null, event.version])
    if (renderOnLoad) engine.render()
  })
  engine.on('graph:cleared', (event) => sourceEvents.push(['clear', null, event.version]))
  const withLabel = (label) => ({ ...graph, nodes: [graph.nodes[0], { ...graph.nodes[1], label }] })
  let shape = 'rectangle'
  let editingGraph
  engine.mount(surface)
  const input = attachGraphInput(surface, engine, renderer, {
    ...(id === 'optOut' ? { focusOnPointerDown: false } : {}),
    policy: () => ({ dragSelectedNodes: true, regionSelection: { activation: 'shift', shape } }),
    onSelectionChange: () => {},
    onRegionChange: (event) => regions.push(event.phase + (event.reason ? ':' + event.reason : '')),
    onClick: (target) => { if (target) clicks.push(target.type) },
    onDragLifecycle: (event) => drags.push([event.phase, event.reason])
  })
  engine.render()
  window.samples[id] = {
    clicks, drags, regions, sourceEvents, editingEvents,
    viewport: () => engine.getViewport(),
    place() { engine.setViewport({ zoom: 1, center: { x: 0, y: 0 } }) },
    position(id) { return engine.store.getNode(id)?.position },
    nodePoint(id) { return worldToScreen(engine.getViewport(), engine.store.getNode(id).position) },
    selectGroup() { engine.setInteractionState({ selectedNodeIds: ['a', 'b'] }) },
    addUnrelated() {
      return input.updateGraph({ ...graph, nodes: [graph.nodes[0], { ...graph.nodes[1], label: engine.store.getNode('b')?.label }, { id: 'c', position: { x: 0, y: -60 } }] })
    },
    installEditing(controlled) {
      editingHandle?.dispose()
      editingEvents.length = 0
      editingGraph = {
        nodes: [
          { ...graph.nodes[0], attributes: { ports: [{ id: 'out', side: 'right', direction: 'out' }] } },
          { ...graph.nodes[1], attributes: { ports: [{ id: 'in', side: 'left', direction: 'in' }] } }
        ],
        edges: []
      }
      input.updateGraph(editingGraph, 'replace')
      const editing = createEdgeEditing({
        renderer, container: surface, newEdge: () => ({ id: 'created' }),
        onCancel: (event) => editingEvents.push(['cancel', event.reason]),
        ...(controlled ? { onProposal: (proposal) => editingEvents.push([
          'proposal', proposal.isCurrent(), proposal.plan.baseVersion, engine.store.getVersion()
        ]) } : {})
      })
      editingHandle = installGraphExtension(engine, editing)
      engine.render()
      return editing.getPortHandles()
    },
    refreshEditing(mode) {
      if (mode === 'load' || mode === 'rendering-load') {
        renderOnLoad = mode === 'rendering-load'
        try { return engine.loadGraph(editingGraph) } finally { renderOnLoad = false }
      }
      const nodes = [...editingGraph.nodes]
      if (mode === 'unrelated') nodes.push({id:'c',position:{x:0,y:-60}})
      if (mode === 'target') nodes[1] = { ...nodes[1], label:'Changed target' }
      return input.updateGraph({ ...editingGraph, nodes })
    },
    disposeEditing() { editingHandle?.dispose() },
    directLoad(label) { engine.loadGraph(withLabel(label)) },
    clear() { engine.store.clear() },
    original() { return input.updateGraph(graph) },
    edge(id) { return engine.store.getEdge(id) },
    detach: () => input(),
    removeTarget() { return input.updateGraph({ nodes: [graph.nodes[0]] }) },
    shape(next) { shape = next },
    read() { return engine.store.getNode('b')?.label },
    update(label, policy) {
      return input.updateGraph({ ...graph, nodes: [graph.nodes[0], { ...graph.nodes[1], label }] }, policy)
    }
  }
}
`

const bundle = await build({
  stdin: { contents: fixture, resolveDir: settings.resolveDir },
  alias: settings.alias,
  bundle: true,
  format: 'esm',
  write: false,
  target: 'es2022'
})

const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 760 } })
  await page.setContent(`
    <style>
      body { height: 1800px; margin: 0 }
      #outside { position: fixed; top: 0; right: 0; z-index: 2 }
      .surface { width: 420px; height: 260px; position: absolute }
      #first { top: 550px; left: 0 } #second { top: 550px; left: 440px }
      #optOut { top: 830px; left: 0 } #unfocusable { top: 830px; left: 440px }
      #overlay { position: absolute; top: 8px; left: 8px; z-index: 2 }
    </style>
    <button id="outside">Outside</button>
    <div class="surface" id="first" tabindex="0"><input id="overlay" aria-label="Overlay"></div>
    <div class="surface" id="second" tabindex="0"></div>
    <div class="surface" id="optOut" tabindex="0"></div>
    <div class="surface" id="unfocusable"></div>
  `)
  await page.addScriptTag({
    content: bundle.outputFiles[0].text,
    type: 'module'
  })
  await page.waitForFunction(
    () => Object.keys(window.samples ?? {}).length === 4
  )
  const outside = page.getByRole('button', { name: 'Outside' })
  const first = page.locator('#first')
  await page.evaluate(() => scrollTo(0, 100))
  const box = await first.boundingBox()
  assert.ok(box)
  for (const point of [
    [110, 130],
    [210, 130],
    [18, 235]
  ]) {
    await outside.focus()
    await page.mouse.click(box.x + point[0], box.y + point[1])
    await expect(first).toBeFocused()
    assert.equal(await page.evaluate(() => scrollY), 100)
  }
  assert.deepEqual(await page.evaluate(() => window.samples.first.clicks), [
    'node',
    'edge',
    'canvas'
  ])
  const input = page.getByRole('textbox', { name: 'Overlay' })
  await input.click()
  await expect(input).toBeFocused()
  const second = page.locator('#second')
  const secondBox = await second.boundingBox()
  assert.ok(secondBox)
  await page.mouse.click(secondBox.x + 110, secondBox.y + 130)
  await expect(second).toBeFocused()
  await page.mouse.move(box.x + 110, box.y + 130)
  await page.mouse.down()
  await page.mouse.move(box.x + 145, box.y + 155)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  assert.deepEqual(await page.evaluate(() => window.samples.first.drags), [
    ['started', undefined],
    ['cancelled', 'escape']
  ])

  await page.evaluate(() => scrollTo(0, 300))
  for (const id of ['optOut', 'unfocusable']) {
    await outside.focus()
    const bounds = await page.locator('#' + id).boundingBox()
    assert.ok(bounds)
    await page.mouse.click(bounds.x + 110, bounds.y + 130)
    await expect(outside).toBeFocused()
    assert.deepEqual(
      await page.evaluate((id) => window.samples[id].clicks, id),
      ['node']
    )
  }

  if (process.platform === 'darwin') {
    const count = await page.evaluate(() => window.samples.second.clicks.length)
    await page.evaluate(() => {
      document.addEventListener('contextmenu', (event) => {
        window.contextClicks = (window.contextClicks ?? 0) + 1
        event.preventDefault()
      })
      scrollTo(0, 100)
    })
    await page.keyboard.down('Control')
    await page.mouse.click(secondBox.x + 110, secondBox.y + 130)
    await page.keyboard.up('Control')
    await page.waitForFunction(() => window.contextClicks === 1)
    assert.equal(
      await page.evaluate(() => window.samples.second.clicks.length),
      count
    )
  }
  await page.evaluate(() => scrollTo(0, 100))
  for (const shape of ['rectangle', 'polygon']) {
    await page.evaluate((shape) => {
      window.samples.second.regions.length = 0
      window.samples.second.shape(shape)
    }, shape)
    await page.keyboard.down('Shift')
    await page.mouse.move(secondBox.x + 20, secondBox.y + 22)
    await page.mouse.down()
    await page.mouse.move(secondBox.x + 380, secondBox.y + 25)
    assert.equal(
      await page.evaluate(() => window.samples.second.update('Earlier')),
      'deferred'
    )
    assert.equal(
      await page.evaluate(
        (shape) => window.samples.second.update(shape),
        shape
      ),
      'deferred'
    )
    assert.notEqual(
      await page.evaluate(() => window.samples.second.read()),
      shape
    )
    await page.mouse.move(secondBox.x + 380, secondBox.y + 235)
    if (shape === 'polygon')
      await page.mouse.move(secondBox.x + 20, secondBox.y + 235)
    await page.mouse.up()
    await page.keyboard.up('Shift')
    await page.waitForFunction(
      (shape) => window.samples.second.read() === shape,
      shape
    )
    const phases = await page.evaluate(() => window.samples.second.regions)
    assert.ok(phases.includes('proposed'), phases.join(', '))
    assert.ok(
      !phases.some((phase) => phase.startsWith('cancelled')),
      phases.join(', ')
    )
  }

  const update = (label, policy) =>
    page.evaluate(
      ([text, mode]) => window.samples.second.update(text, mode),
      [label, policy]
    )
  const startRegion = async () => {
    await page.keyboard.down('Shift')
    await page.mouse.move(secondBox.x + 16, secondBox.y + 15)
    await page.mouse.down()
    await page.mouse.move(secondBox.x + 365, secondBox.y + 205)
  }
  const graphState = () =>
    page.evaluate(() => ({
      viewport: window.samples.second.viewport(),
      label: window.samples.second.read(),
      events: window.samples.second.drags
    }))
  const loaded = await page.evaluate(() => {
    const sample = window.samples.unfocusable
    sample.directLoad('External B')
    const update = sample.original()
    return { update, label: sample.read(), events: sample.sourceEvents }
  })
  assert.equal(loaded.update, 'applied')
  assert.equal(loaded.label, undefined)
  assert.deepEqual(
    loaded.events.map(([kind, label]) => [kind, label]),
    [
      ['load', 'External B'],
      ['load', null]
    ]
  )

  await page.evaluate(() => window.samples.second.shape('rectangle'))
  await startRegion()
  assert.equal(await update('Published after Escape'), 'deferred')
  await page.keyboard.up('Shift')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await page.waitForFunction(
    () => window.samples.second.read() === 'Published after Escape'
  )
  assert.equal(
    await page.evaluate(
      () =>
        window.samples.second.regions.filter(
          (phase) => phase === 'cancelled:escape'
        ).length
    ),
    1
  )

  await page.mouse.move(secondBox.x + 18, secondBox.y + 24)
  await page.mouse.down()
  await page.mouse.move(secondBox.x + 98, secondBox.y + 24)
  assert.equal(await update('Pan update'), 'applied')
  await page.mouse.move(secondBox.x + 218, secondBox.y + 24)
  await page.mouse.up()
  assert.equal((await graphState()).viewport.center.x, -200)

  const firstState = () => page.evaluate(() => window.samples.first.drags)
  await page.mouse.move(box.x + 310, box.y + 130)
  await page.mouse.down()
  await page.mouse.move(box.x + 335, box.y + 148)
  await page.evaluate(() => window.samples.first.removeTarget())
  await page.mouse.up()
  assert.deepEqual((await firstState()).slice(-2), [
    ['started', undefined],
    ['cancelled', 'graph-updated']
  ])

  await page.evaluate(() => window.samples.second.place())
  const touch = await page.context().newCDPSession(page)
  const fingers = (distance) => [
    { id: 1, x: secondBox.x + 170 - distance, y: secondBox.y + 32 },
    { id: 2, x: secondBox.x + 170 + distance, y: secondBox.y + 32 }
  ]
  await touch.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: fingers(35)
  })
  await touch.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: fingers(45)
  })
  assert.equal(await update('Pinch update'), 'applied')
  await touch.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: fingers(70)
  })
  await touch.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: []
  })
  assert.ok((await graphState()).viewport.zoom > 1.8)

  await page.evaluate(() => window.samples.second.place())
  let node = await page.evaluate(() => window.samples.second.nodePoint('a'))
  await page.mouse.move(secondBox.x + node.x, secondBox.y + node.y)
  await page.mouse.down()
  await page.mouse.move(secondBox.x + node.x + 20, secondBox.y + node.y)
  assert.equal(await update('Unrelated during drag'), 'applied')
  await page.mouse.move(secondBox.x + node.x + 60, secondBox.y + node.y)
  await page.mouse.up()
  assert.equal(
    await page.evaluate(() => window.samples.second.position('a').x),
    -40
  )

  await update('Reset before group', 'replace')
  await page.evaluate(() => window.samples.second.selectGroup())
  node = await page.evaluate(() => window.samples.second.nodePoint('a'))
  await page.mouse.move(secondBox.x + node.x, secondBox.y + node.y)
  await page.mouse.down()
  await page.mouse.move(secondBox.x + node.x + 15, secondBox.y + node.y)
  assert.equal(
    await page.evaluate(() => window.samples.second.addUnrelated()),
    'deferred'
  )
  await page.mouse.move(secondBox.x + node.x + 55, secondBox.y + node.y)
  await page.mouse.up()
  await page.waitForFunction(() => window.samples.second.position('c'))
  assert.equal(
    await page.evaluate(() => window.samples.second.position('a').x),
    -45
  )
  assert.equal(
    await page.evaluate(() => window.samples.second.position('b').x),
    155
  )

  await startRegion()
  assert.equal(await update('Explicit replacement', 'replace'), 'applied')
  await page.mouse.up()
  await page.keyboard.up('Shift')
  assert.ok(
    await page.evaluate(() =>
      window.samples.second.regions.includes('cancelled:graph-updated')
    )
  )

  for (const kind of ['load', 'clear']) {
    await update('Before external reset', 'replace')
    await startRegion()
    assert.equal(await update('Superseded queued refresh'), 'deferred')
    const cursor = await page.evaluate(
      ([kind, label]) => {
        const sample = window.samples.second
        const before = sample.sourceEvents.length
        if (kind === 'load') sample.directLoad(label)
        else sample.clear()
        return before
      },
      [kind, 'Direct owner']
    )
    await page.mouse.up()
    await page.keyboard.up('Shift')
    const result = await page.evaluate((cursor) => {
      const sample = window.samples.second
      return {
        label: sample.read(),
        events: sample.sourceEvents.slice(cursor),
        terminal: sample.regions
          .filter((phase) => phase.startsWith('cancelled'))
          .at(-1)
      }
    }, cursor)
    assert.equal(result.label, kind === 'load' ? 'Direct owner' : undefined)
    assert.deepEqual(
      result.events.map(([event, label]) => [event, label]),
      [[kind, kind === 'load' ? 'Direct owner' : null]]
    )
    assert.equal(result.terminal, 'cancelled:source-changed')
  }

  const ports = await page.evaluate(() =>
    window.samples.second.installEditing()
  )
  const source = ports.find((port) => port.portId === 'out').point
  const target = ports.find((port) => port.portId === 'in').point
  await page.mouse.move(secondBox.x + source.x, secondBox.y + source.y)
  await page.mouse.down()
  await page.mouse.move(secondBox.x + target.x, secondBox.y + target.y)
  assert.equal(
    await page.evaluate(() => window.samples.second.refreshEditing()),
    'unchanged'
  )
  await page.mouse.up()
  await page.waitForFunction(
    () => window.samples.second.edge('created')?.target === 'b'
  )
  for (const mode of [
    'unrelated',
    'target',
    'load',
    'rendering-load',
    'cleanup'
  ]) {
    const ports = await page.evaluate(() =>
      window.samples.second.installEditing(true)
    )
    const first = ports.find((port) => port.portId === 'out').point
    const last = ports.find((port) => port.portId === 'in').point
    await page.mouse.move(secondBox.x + first.x, secondBox.y + first.y)
    await page.mouse.down()
    await page.mouse.move(secondBox.x + last.x, secondBox.y + last.y)
    const before = await page.evaluate((mode) => {
      const sample = window.samples.second
      const cursor = sample.sourceEvents.length
      const result =
        mode === 'cleanup'
          ? sample.disposeEditing()
          : sample.refreshEditing(mode)
      return { cursor, result }
    }, mode)
    if (mode === 'unrelated' || mode === 'target')
      assert.equal(before.result, 'applied')
    await page.mouse.up()
    const outcome = await page.evaluate((cursor) => {
      const sample = window.samples.second
      return {
        events: sample.editingEvents,
        loads: sample.sourceEvents.slice(cursor)
      }
    }, before.cursor)
    if (mode === 'unrelated') {
      assert.equal(outcome.loads.length, 1)
      const version = outcome.loads[0][2]
      assert.deepEqual(outcome.events, [['proposal', true, version, version]])
    } else {
      assert.deepEqual(outcome.events, [
        ['cancel', mode === 'cleanup' ? 'disabled' : 'stale']
      ])
    }
  }

  await update('Last before detach', 'replace')

  await startRegion()
  assert.equal(await update('Dropped on detach'), 'deferred')
  await page.evaluate(() => window.samples.second.detach())
  await page.mouse.up()
  await page.keyboard.up('Shift')
  assert.equal((await graphState()).label, 'Last before detach')
  assert.equal(await update('After detach'), 'disposed')
  console.log(
    'DOM input passed, including direct load/clear ownership, region, lasso, pan, group drag and current controlled proposals after compatible edge refreshes.'
  )
} finally {
  await browser.close()
}
