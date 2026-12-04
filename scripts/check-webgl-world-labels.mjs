import assert from 'node:assert/strict'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { build } from 'esbuild'
import { chromium } from '@playwright/test'

const root = fileURLToPath(new URL('..', import.meta.url))
const baseline = process.argv.includes('--baseline')
const bundle = await build({
  stdin: {
    resolveDir: path.join(root, 'apps/storybook'),
    contents: [
      "export { createGraphEngine } from '@graphspotlight/engine'",
      "export { createViewport } from '@graphspotlight/renderer'",
      "export { WebGLGraphRenderer } from '@graphspotlight/renderer-webgl'"
    ].join('\n')
  },
  tsconfigRaw: { compilerOptions: {} },
  bundle: true,
  globalName: 'sdk',
  format: 'iife',
  write: false
})
const browser = await chromium.launch()
try {
  const results = []
  for (const dpr of [1, 2]) {
    const page = await browser.newPage({ deviceScaleFactor: dpr })
    await page.setContent('<main style="width:540px;height:240px"></main>')
    await page.addScriptTag({ content: bundle.outputFiles[0].text })
    results.push(await page.evaluate(check))
    await page.close()
  }
  for (const { world, screen } of results) {
    assert.equal(screen.measurements, 1, 'CSS-pixel WebGL metric cache')
    for (const sample of screen.samples) assert.equal(sample.delta, 0)
    if (baseline)
      assert.ok(
        world.samples.some(({ delta }) => delta > 0.1),
        'baseline reproduced'
      )
    else {
      assert.equal(
        world.measurements,
        1,
        'world WebGL reuses the authored font metrics'
      )
      for (const sample of world.samples)
        assert.ok(
          sample.delta < 1e-7,
          'world paint, pick and SVG use the same bounds'
        )
    }
  }
  process.stdout.write(
    JSON.stringify(
      {
        chromium: browser.version(),
        baseline,
        results
      },
      null,
      2
    ) + '\n'
  )
} finally {
  await browser.close()
}

function check() {
  const {
    sdk,
    document,
    CanvasRenderingContext2D,
    DOMParser,
    devicePixelRatio
  } = globalThis
  const backingColor = '#fef3c7'
  const labelText = 'MMMMMmmWiil / 999'
  const host = document.querySelector('main')
  const context = CanvasRenderingContext2D.prototype
  const fillRect = context.fillRect
  const measureText = context.measureText
  const fillText = context.fillText
  const isVisibleLayer = (drawing) =>
    drawing.canvas.dataset.graphoraRendererLayer === 'labels'
  let box, effectiveFont, measurements
  context.fillRect = function (x, y, width, height) {
    if (isVisibleLayer(this) && this.fillStyle === backingColor)
      box = { x, y, width, height }
    return fillRect.call(this, x, y, width, height)
  }
  context.measureText = function (text) {
    if (isVisibleLayer(this) && text === labelText) measurements++
    return measureText.call(this, text)
  }
  context.fillText = function (text, ...args) {
    if (isVisibleLayer(this) && text === labelText)
      effectiveFont =
        (Number(/([\d.]+)px/.exec(this.font)?.[1]) * this.getTransform().a) /
        devicePixelRatio
    return Reflect.apply(fillText, this, [text, ...args])
  }

  const sample = (worldSize) => {
    measurements = 0
    const renderer = new sdk.WebGLGraphRenderer({
      labels: { mode: 'all', ...(worldSize ? { worldSize: {} } : {}) }
    })
    const engine = sdk.createGraphEngine({
      renderer,
      viewport: sdk.createViewport({ width: 540, height: 240, zoom: 0.42 }),
      graph: {
        nodes: [{ id: 'label', label: labelText, position: { x: 0, y: 0 } }]
      },
      theme: {
        label: {
          fontSize: 19,
          fontFamily: 'Arial',
          fontWeight: '400',
          backgroundFill: backingColor,
          backgroundPadding: 3
        }
      }
    })
    engine.mount(host)
    const samples = [0.42, 0.67].map((zoom) => {
      box = undefined
      effectiveFont = undefined
      engine.setViewport({ zoom })
      engine.render()
      if (
        renderer.backend !== 'webgl' ||
        renderer.getFrameReport().labels !== 1 ||
        !box
      )
        throw new Error(
          'The active WebGL label layer did not draw the fixture.'
        )
      const canvas = host.querySelector(
        'canvas[data-graphora-renderer-layer="labels"]'
      )
      if (canvas.width !== 540 * devicePixelRatio)
        throw new Error('Incorrect WebGL label-layer backing resolution.')
      if (Math.abs(effectiveFont - (worldSize ? 19 * zoom : 19)) > 0.001)
        throw new Error('Incorrect visible font size: ' + effectiveFont)
      const picked = renderer.pickLabel({
        x: box.x + box.width / 2,
        y: box.y + box.height / 2
      })
      if (picked?.label.text !== labelText)
        throw new Error('No label at its painted center.')
      const hit = picked.label.bounds
      const svg = new DOMParser()
        .parseFromString(
          renderer.exportSvg({ scope: 'viewport' }).svg,
          'image/svg+xml'
        )
        .querySelector('rect[fill="' + backingColor + '"]')
      if (!svg) throw new Error('Missing SVG backing.')
      const vector = Object.fromEntries(
        ['x', 'y', 'width', 'height'].map((name) => [
          name,
          Number(svg.getAttribute(name))
        ])
      )
      const picking = {
        x: hit.left,
        y: hit.top,
        width: hit.right - hit.left,
        height: hit.bottom - hit.top
      }
      const delta = Math.max(
        ...Object.keys(box).flatMap((key) => [
          Math.abs(box[key] - vector[key]),
          Math.abs(box[key] - picking[key])
        ])
      )
      if (
        Math.max(
          ...Object.keys(vector).map((key) =>
            Math.abs(vector[key] - picking[key])
          )
        ) > 1e-7
      )
        throw new Error('Canvas picking and SVG disagree.')
      return { zoom, painted: box, vector, picking, delta }
    })
    engine.destroy()
    return { measurements, samples }
  }
  return { dpr: devicePixelRatio, world: sample(true), screen: sample(false) }
}
