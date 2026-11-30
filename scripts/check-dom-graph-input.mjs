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
      alias: Object.fromEntries(
        ['core', 'engine', 'interactions', 'layouts', 'renderer'].map(
          (name) => [
            '@graphspotlight/' + name,
            path.join(root, 'packages', name, 'dist/index.js')
          ]
        )
      )
    }

const fixture = `
import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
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
  const clicks = [], drags = []
  engine.mount(surface)
  attachGraphInput(surface, engine, renderer, {
    ...(id === 'optOut' ? { focusOnPointerDown: false } : {}),
    onClick: (target) => { if (target) clicks.push(target.type) },
    onDragLifecycle: (event) => drags.push([event.phase, event.reason])
  })
  engine.render()
  window.samples[id] = { clicks, drags }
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
  console.log(
    'DOM focus, native overlay focus, opt-out, outside scroll, multiple graphs and Escape passed.'
  )
} finally {
  await browser.close()
}
