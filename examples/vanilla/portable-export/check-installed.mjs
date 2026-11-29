/* global Image */
import assert from 'node:assert/strict'
import path from 'node:path'
import { realpathSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import process from 'node:process'
import { URL, fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { chromium } from '@playwright/test'
import { withPackedConsumer } from '../../../scripts/packed-consumer.mjs'

const root = fileURLToPath(new URL('../../..', import.meta.url))
const output = process.argv[2]
if (!output) throw new Error('Provide a new JSON report path.')

await withPackedConsumer(
  root,
  async ({ consumer, run, artifacts, versionChecks }) => {
    const entry = path.join(consumer, 'acceptance.mjs')
    await writeFile(
      entry,
      `
import React from 'react'
import { createRoot } from 'react-dom/client'
import { Graph } from '@graphspotlight/react'
import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer, createViewport, exportGraphImage, exportGraphSvg } from '@graphspotlight/renderer'
const graph = {
  nodes: [{ id: 'a', label: '名前  Cafe\\u0301', position: { x: -60, y: -20 } }, {id: 'b', label: 'مراجعة', position: { x: 60, y: 20 } }],
  edges: [{ id: 'edge', source: 'a', target: 'b', directed: true }]
}
const viewport = createViewport({ width: 315, height: 195 })
const vanillaRenderer = new CanvasGraphRenderer()
const engine = createGraphEngine({ graph, renderer: vanillaRenderer, viewport })
engine.mount(document.querySelector('#vanilla'))
engine.render()
const reactRoot = createRoot(document.querySelector('#react'))
let reactRenderer
const options = { scope: 'graph', padding: 12, backgroundColor: '#ffffff' }
function capture(renderer) {
  const png = exportGraphImage(renderer, { ...options, pixelRatio: 1.25 })
  const svg = exportGraphSvg(renderer, options)
  return [png.dataUrl, svg.dataUrl]
}
reactRoot.render(React.createElement(Graph, {
  graph, defaultViewport: viewport, style: { width: 315, height: 195 },
  rendererFactory: () => (reactRenderer = new CanvasGraphRenderer()),
  onReady(api) {
    api.render()
    globalThis.results = { vanilla: capture(vanillaRenderer), react: capture(reactRenderer) }
  }
}))
window.dispose = () => { reactRoot.unmount(); engine.destroy() }
`
    )
    const buildResult = await build({
      absWorkingDir: consumer,
      entryPoints: [entry],
      bundle: true,
      write: false,
      metafile: true,
      define: { 'process.env.NODE_ENV': '"production"' }
    })
    for (const name of Object.keys(buildResult.metafile.inputs)) {
      if (name === 'acceptance.mjs') continue
      const resolved = realpathSync(path.join(consumer, name))
      assert.ok(
        resolved.startsWith(path.join(consumer, 'node_modules') + '/'),
        resolved
      )
    }
    const browser = await chromium.launch()
    try {
      const page = await browser.newPage()
      await page.setContent(
        '<div id="vanilla" style="width:315px;height:195px"></div><div id="react"></div>'
      )
      await page.addScriptTag({ content: buildResult.outputFiles[0].text })
      await page.waitForFunction(() => globalThis.results)
      const result = await page.evaluate(async () => {
        const values = globalThis.results
        for (const url of values.react) {
          const image = new Image()
          image.src = url
          await image.decode()
        }
        globalThis.dispose()
        return values
      })
      assert.deepEqual(result.react, result.vanilla)
      assert.equal(await page.locator('canvas').count(), 0)
      await writeFile(
        output,
        JSON.stringify(
          {
            revision: run('git', ['rev-parse', 'HEAD']).trim(),
            chromium: browser.version(),
            node: process.version,
            allBundledImportsFromInstalledConsumer: true,
            artifacts: artifacts.length,
            versionChecks: versionChecks.length,
            identicalPngAndSvg: true,
            canvasesAfterUnmount: 0
          },
          null,
          2
        ) + '\n',
        { flag: 'wx' }
      )
    } finally {
      await browser.close()
    }
  }
)
