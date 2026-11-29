import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import process from 'node:process'
import { chromium } from '@playwright/test'

const [, , baseline, candidate = process.cwd(), ...filters] = process.argv
if (!baseline) {
  throw new Error(
    'Usage: node scripts/rendering-hillclimb.mjs <built baseline> [built candidate] [fixture names...]'
  )
}
const roots = { baseline: resolve(baseline), candidate: resolve(candidate) }
const rasterize = {
  baseline: process.env.GRAPHORA_RENDER_BASELINE_BITMAP === '1',
  candidate: process.env.GRAPHORA_RENDER_CANDIDATE_BITMAP === '1'
}
const server = createServer(async (request, response) => {
  const route =
    /^\/(baseline|candidate)(?:\/(core|renderer)\/([\w-]+\.js))?$/.exec(
      request.url ?? ''
    )
  if (!route) {
    response.writeHead(404).end()
    return
  }
  const [, variant, name, file] = route
  try {
    if (file) {
      const source = await readFile(
        resolve(roots[variant], 'packages', name, 'dist', file)
      )
      response.writeHead(200, { 'Content-Type': 'text/javascript' }).end(source)
    } else {
      response.writeHead(200, { 'Content-Type': 'text/html' })
        .end(`<!doctype html>
<meta charset="utf-8">
<style>body{margin:0} #graph{width:1000px;height:700px}</style>
<script type="importmap">{"imports":{"@graphspotlight/core":"/${variant}/core/index.js"}}</script>
<div id="graph"></div>`)
    }
  } catch {
    response.writeHead(404).end()
  }
})

async function setup(page, url, fixture) {
  await page.goto(url)
  await page.evaluate(
    async ({ nodes: count, icons, zoom, variant, bitmap }) => {
      const api = await import(`/${variant}/renderer/index.js`)
      const {
        DEFAULT_RENDER_THEME: theme,
        DEFAULT_INTERACTION_RENDER_STATE: interaction
      } = api
      const width = 1000
      const height = 700
      const columns = Math.ceil(Math.sqrt(count * 1.5))
      const nodes = Array.from({ length: count }, (_, id) => ({
        id,
        key: String(id),
        position: {
          x: ((id % columns) - Math.floor(columns / 2)) * 20,
          y: (Math.floor(id / columns) - Math.floor(count / columns / 2)) * 20
        },
        radius: 8,
        size: { width: 16, height: 16 },
        attributes: {},
        needsLayout: false,
        style: theme.node
      }))
      const edges = Array.from({ length: Math.floor(count * 1.5) }, (_, id) => {
        const source = nodes[id % count]
        const target = nodes[(id + (id < count ? 1 : columns)) % count]
        return {
          id,
          key: String(id),
          sourceId: source.id,
          sourceKey: source.key,
          sourcePoint: source.position,
          targetId: target.id,
          targetKey: target.key,
          targetPoint: target.position,
          attributes: {},
          directed: id % 5 !== 0,
          style: theme.edge
        }
      })
      const cache = api.createCanvasImageCache({ rasterize: bitmap })
      const assets = Array.from({ length: icons }, (_, index) => {
        const paths = Array.from(
          { length: 9 },
          (_, ring) =>
            `<path d="M${ring * 2} 36Q24 ${(ring + index) % 31} 64 ${ring * 4}" fill="none" stroke="hsl(${(index * 41 + ring * 24) % 360} 72% 55%)" stroke-width="3"/>`
        ).join('')
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="40" viewBox="0 0 64 40"><rect width="64" height="40" rx="6" fill="#0f172a"/>${paths}</svg>`
        return cache.acquire(`data:image/svg+xml,${encodeURIComponent(svg)}`)
      })
      await Promise.all(
        assets.map(
          (asset) =>
            new Promise((resolve, reject) => {
              function check(state) {
                if (state.status === 'ready') {
                  stop()
                  if (
                    bitmap &&
                    !(state.source instanceof globalThis.ImageBitmap)
                  ) {
                    reject(
                      new Error('The benchmark requested a decoded bitmap.')
                    )
                    return
                  }
                  resolve()
                } else if (state.status !== 'loading') {
                  stop()
                  reject(
                    new Error(`SVG fixture failed to load: ${state.status}`)
                  )
                }
              }
              const stop = asset.subscribe(check)
              check(asset.getState())
            })
        )
      )
      const visuals = assets.map((asset, index) =>
        api.createCanvasImageVisual(asset, {
          width: 16,
          height: 14,
          fit: index % 2 === 0 ? 'contain' : 'cover'
        })
      )
      const renderer = new api.CanvasGraphRenderer({
        pixelRatio: () => 1,
        ...(icons > 0
          ? { visuals: { node: (node) => visuals[node.id % icons] } }
          : {})
      })
      const graph = globalThis.document.querySelector('#graph')
      renderer.mount(graph)
      renderer.resize({ width, height })
      const viewport = api.createViewport({ width, height, zoom })
      const snapshot = api.freezeRenderSnapshot({
        nodes,
        edges,
        labels: [],
        viewport,
        theme,
        interaction
      })
      const canvas = graph.querySelector('canvas')
      const context = canvas.getContext('2d')
      const frames = {
        redraw: [snapshot],
        pan: Array.from({ length: 12 }, (_, frame) =>
          api.freezeRenderSnapshot({
            ...snapshot,
            viewport: {
              ...viewport,
              center: { x: (frame % 4) * 8, y: Math.floor(frame / 4) * 6 }
            }
          })
        ),
        zoom: Array.from({ length: 12 }, (_, frame) =>
          api.freezeRenderSnapshot({
            ...snapshot,
            viewport: { ...viewport, zoom: zoom * (1 + frame * 0.018) }
          })
        )
      }
      globalThis.graphoraRenderBenchmark = {
        render(workload, repetitions, readback) {
          const selected = frames[workload]
          const started = globalThis.performance.now()
          for (let i = 0; i < repetitions; i++) {
            renderer.render(selected[i % selected.length])
            if (readback) context.getImageData(0, 0, width, height)
          }
          return (globalThis.performance.now() - started) / repetitions
        },
        async verify({ capturePng, comparePng } = {}) {
          const results = []
          for (const [index, frame] of [
            snapshot,
            frames.pan[7],
            frames.zoom[7]
          ].entries()) {
            renderer.render(frame)
            const pixels = context.getImageData(0, 0, width, height).data
            const center = api.worldToScreen(
              frame.viewport,
              frame.nodes.find(
                ({ position }) => position.x === 0 && position.y === 0
              ).position
            )
            const hit = renderer.pick(center)?.nodeId
            const fallbacks = renderer.exportImage().assetFallbacks?.length ?? 0
            const hash = await globalThis.crypto.subtle.digest(
              'SHA-256',
              pixels
            )
            const result = {
              hash: Array.from(new Uint8Array(hash)).join('.'),
              hit,
              fallbacks
            }
            if (capturePng) result.png = canvas.toDataURL()
            if (comparePng) {
              const baseline = await globalThis.createImageBitmap(
                await (await globalThis.fetch(comparePng[index])).blob()
              )
              const scratch = globalThis.document.createElement('canvas')
              scratch.width = width
              scratch.height = height
              const copy = scratch.getContext('2d')
              copy.drawImage(baseline, 0, 0)
              baseline.close()
              const reference = copy.getImageData(0, 0, width, height).data
              let difference = 0
              let changedPixels = 0
              for (let i = 0; i < pixels.length; i += 4) {
                const delta =
                  Math.abs(reference[i] - pixels[i]) +
                  Math.abs(reference[i + 1] - pixels[i + 1]) +
                  Math.abs(reference[i + 2] - pixels[i + 2])
                difference += delta
                if (delta > 0) changedPixels++
              }
              result.meanColorDifference = difference / (width * height * 3)
              result.changedPixels = changedPixels
            }
            results.push(result)
          }
          return results
        },
        destroy() {
          renderer.destroy()
          cache.dispose()
        }
      }
    },
    fixture
  )
}

function median(values) {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]
}

const fixtures =
  process.env.GRAPHORA_RENDER_HOLDOUT === '1'
    ? [{ name: 'svg-holdout', nodes: 7200, icons: 24, zoom: 1.1 }]
    : [
        { name: 'plain', nodes: 5000, icons: 0, zoom: 0.7 },
        { name: 'svg-shared', nodes: 1000, icons: 1, zoom: 1 },
        { name: 'svg-catalogue', nodes: 5000, icons: 16, zoom: 0.7 }
      ]
for (const name of filters) {
  if (!fixtures.some((fixture) => fixture.name === name))
    throw new Error(`Unknown fixture: ${name}`)
}
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
try {
  const browser = await chromium.launch({
    args: [
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding'
    ]
  })
  try {
    for (const fixture of fixtures.filter(
      ({ name }) => filters.length === 0 || filters.includes(name)
    )) {
      const pages = await Promise.all(
        ['baseline', 'candidate'].map(async (variant) => {
          const page = await browser.newPage({
            viewport: { width: 1000, height: 700 }
          })
          await setup(
            page,
            `http://127.0.0.1:${server.address().port}/${variant}`,
            { ...fixture, variant, bitmap: rasterize[variant] }
          )
          return page
        })
      )
      try {
        const compareImages =
          fixture.icons > 0 && rasterize.baseline !== rasterize.candidate
        const baselineOutput = await pages[0].evaluate(
          (capturePng) =>
            globalThis.graphoraRenderBenchmark.verify({ capturePng }),
          compareImages
        )
        const candidateOutput = await pages[1].evaluate(
          (comparePng) =>
            globalThis.graphoraRenderBenchmark.verify({ comparePng }),
          compareImages ? baselineOutput.map(({ png }) => png) : null
        )
        const semantics = (items) =>
          items.map(({ hit, fallbacks }) => ({ hit, fallbacks }))
        assert.deepEqual(semantics(candidateOutput), semantics(baselineOutput))
        assert.ok(
          baselineOutput.every(
            ({ fallbacks, hit }) => fallbacks === 0 && hit !== undefined
          )
        )
        if (compareImages) {
          assert.ok(
            candidateOutput.every(
              ({ meanColorDifference }) => meanColorDifference < 12
            )
          )
        } else {
          assert.deepEqual(
            candidateOutput,
            baselineOutput,
            `${fixture.name} pixels`
          )
        }
        for (const [workload, readback] of [
          ['redraw', false],
          ['pan', false],
          ['zoom', false],
          ['pan', true]
        ]) {
          if (
            process.env.GRAPHORA_RENDER_WORKLOAD &&
            workload !== process.env.GRAPHORA_RENDER_WORKLOAD
          )
            continue
          const measure = async (index, times) => {
            await pages[index].bringToFront()
            return pages[index].evaluate(
              ([workload, times, readback]) =>
                globalThis.graphoraRenderBenchmark.render(
                  workload,
                  times,
                  readback
                ),
              [workload, times, readback]
            )
          }
          await measure(0, 14)
          await measure(1, 14)
          const pairs = []
          for (let sample = 0; sample < 9; sample++) {
            if (sample % 2 === 0) {
              pairs.push([await measure(0, 6), await measure(1, 6)])
            } else {
              const candidateMs = await measure(1, 6)
              pairs.push([await measure(0, 6), candidateMs])
            }
          }
          process.stdout.write(
            `${JSON.stringify({
              ...fixture,
              rasterize,
              verification: candidateOutput,
              workload,
              readback,
              browser: browser.version(),
              baselineMs: median(pairs.map(([ms]) => ms)),
              candidateMs: median(pairs.map(([, ms]) => ms)),
              reductionPercent: median(
                pairs.map(([a, b]) => ((a - b) / a) * 100)
              ),
              pairs
            })}\n`
          )
        }
      } finally {
        for (const page of pages) {
          await page.evaluate(() =>
            globalThis.graphoraRenderBenchmark.destroy()
          )
          await page.close()
        }
      }
    }
  } finally {
    await browser.close()
  }
} finally {
  await new Promise((resolve) => server.close(resolve))
}
