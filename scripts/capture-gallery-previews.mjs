#!/usr/bin/env node
// Captures the gallery preview images, examples/gallery/previews/<id>.webp in
// light and previews/dark/<id>.webp in dark, from the real, built example pages with one uniform framing rule.
//
// Usage (against an assembled site, e.g. `pnpm site:build` then
// `pnpm exec vite preview --outDir dist/site --port 4321`):
//
//   node scripts/capture-gallery-previews.mjs [--base http://127.0.0.1:4321] [id ...]
//
// Set GRAPHORA_CHROMIUM to a Chromium binary when the pinned Playwright
// browser is not installed.
//
// Framing rule (VIS-10, V10 of the VIS-01 audit):
// - Only the example's graph surface is captured (its largest visible
//   canvas, preferring `#graph canvas`, or the union of explicit surface
//   selectors), never the page UI around it. A 2 px inset drops host borders.
// - DPR 2, reduced motion, 1440 × 900 viewport unless overridden.
// - Capture once the surface pixels are stable for three samples.
// - Crop a 16:9 window around the drawn content with uniform padding. The
//   content is scaled to fill the frame, but never enlarged beyond 2×
//   its CSS size, so small graphs do not turn into oversized blobs.
//   Dense graphs set `cover` and fill the frame from edge to edge instead.
// - A near-white or near-black surface background is shifted to the gallery's
//   picture colour so every card has the same background; tinted surfaces
//   (maps) keep their own colour. The card supplies the border.
// - Output: 640 × 360 WebP at quality 0.85.

/* global console, window, document, getComputedStyle, scrollY, scrollTo, Image, OffscreenCanvas, btoa -- page.evaluate bodies run in the browser */
import { Buffer } from 'node:buffer'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'
import { chromium } from '@playwright/test'

const root = new URL('..', import.meta.url)
const outputDir = new URL('examples/gallery/previews/', root)
const manifest = JSON.parse(
  await readFile(new URL('examples/manifest.json', root), 'utf8')
)

const args = process.argv.slice(2)
let base = 'http://127.0.0.1:4321'
const ids = []
for (let index = 0; index < args.length; index += 1) {
  if (args[index] === '--base') base = args[++index]
  else ids.push(args[index])
}

const WIDTH = 640
const HEIGHT = 360
const DPR = 2
const MAX_ZOOM = 2
const PADDING = 22 // CSS px around the drawn content
// --product-subtle in examples/shared/product.css
const PANELS = { light: [248, 250, 255], dark: [16, 24, 43] }

// Per-example preparation: bring the demo into the state that shows its
// purpose, and name the surface when the largest canvas is not the graph.
const openLocalGroups = async (page) => {
  for (const name of ['Open services', 'Open nested team']) {
    await page.getByRole('button', { name, exact: true }).click()
    await page.waitForTimeout(900)
  }
}
// The whole map, including the basemap attribution, should fill a 16:9 card.
// Fit all four located services using the demo's camera control.
const geographic = {
  width: 1355,
  fullSurface: true,
  async ready(page) {
    await page.getByText('Map ready').first().waitFor({ timeout: 30_000 })
    await page.locator('#fit').click()
    await page.locator('#basemap-status:empty').waitFor({ state: 'attached' })
    await page.waitForLoadState('networkidle')
  }
}
const groupScope = {
  width: 1000,
  async ready(page) {
    for (const team of ['Company', 'Platform']) {
      await page.getByRole('button', { name: 'Open ' + team }).click()
    }
  }
}
const savedQuery = {
  width: 595,
  ready: (page) => page.locator('[data-preview]').click()
}

const recipes = {
  // At thumbnail sizes the labels are easier to read when the SDK fits
  // a narrow screen before we capture it, instead of shrinking a desktop view.
  'vanilla-quick-start': { width: 425 },
  'react-quick-start': { width: 425 },
  'vanilla-first-graph': { width: 400 },
  'react-first-graph': { width: 400 },
  'vanilla-grid-layout': { width: 442 },
  'vanilla-layout-geometry': { width: 444 },
  'vanilla-force-layout': { width: 468 },
  'vanilla-interaction': { width: 380 },
  playground: {
    width: 1180,
    css: '.stage :not(.graph-host, .graph-host *) { visibility: hidden }'
  },
  'performance-medium-graph': {
    width: 900,
    zoom: 2,
    cover: true,
    css: 'details, summary { visibility: hidden }'
  },
  'vanilla-spatial': { width: 900, zoom: 1, cover: true },
  'vanilla-documentation-references': { width: 900, zoom: 1, cover: true },
  'vanilla-visual-recipes': { width: 560 },
  'vanilla-hop-rings': { width: 700, zoom: 1, cover: true },
  'react-templates': { width: 1180, surface: ['.stage'] },
  'vanilla-csv-import': { width: 410 },
  'vanilla-data-roundtrip': { width: 410 },
  'vanilla-basic': { width: 380 },
  'react-basic': { width: 380 },
  'react-callbacks': { width: 380 },
  'vue-basic': { width: 380 },
  'vanilla-composable-filters': { width: 380 },
  'vanilla-image-export': {
    width: 720,
    surface: ['#exported-image'],
    async ready(page) {
      await page.locator('#graph[data-ready="true"]').waitFor()
      await page.locator('#export-graph').click()
      await page.locator('#exported-image').waitFor()
    }
  },
  'react-explorer': {
    async ready(page) {
      const toggle = page.locator('.path-tools summary')
      await toggle.click()
      await page.getByLabel('Path target').selectOption('payments')
      await page.getByRole('button', { name: 'Show directed path' }).click()
      if (await page.locator('.path-tools[open]').count()) await toggle.click()
    }
  },
  'react-service-map': {
    async ready(page) {
      await page.getByText('Load', { exact: true }).click()
      await page.getByRole('slider', { name: 'Traffic' }).fill('150')
    },
    zoom: 2,
    cover: true
  },
  'react-npm-explorer': {
    width: 1180,
    zoom: 2,
    cover: true,
    css: '.tools, .legend { visibility: hidden }'
  },
  'react-repo-map': {
    width: 980,
    ready: (page) => page.addStyleTag({ content: '.tools { display: none }' })
  },
  'react-graphify-viewer': {
    width: 700,
    css: '.graph > :not(canvas):not(:has(canvas)) { visibility: hidden }'
  },
  'react-agent-replay': {
    width: 980,
    ready: (page) =>
      page.addStyleTag({
        content: '.tools, .legend { visibility: hidden }'
      })
  },
  'react-npm-time-machine': {
    width: 1100,
    async ready(page) {
      // A wide stage in a busy month, with the timeline.
      await page.setViewportSize({ width: 1100, height: 560 })
      await page.goto(`${page.url()}#webpack@2018-03`)
      await page.reload()
      await page.getByRole('slider', { name: 'Time' }).waitFor()
      await page.addStyleTag({
        content:
          '.legend, .graph [aria-label="Graph controls"] { visibility: hidden }'
      })
    }
  },
  'react-fraud-investigation': {
    width: 1300,
    async ready(page) {
      // The traced money from the alert to the ways out of the bank.
      await page.setViewportSize({ width: 1300, height: 640 })
      await page.getByRole('button', { name: 'Follow the money' }).click()
      await page.addStyleTag({
        content: '.graph [aria-label="Graph controls"] { visibility: hidden }'
      })
    }
  },
  'react-dbt-lineage': {
    width: 1300,
    async ready(page) {
      await page.setViewportSize({ width: 1300, height: 620 })
      await page.addStyleTag({ content: '.scope { visibility: hidden }' })
    }
  },
  'vanilla-group-scope': groupScope,
  'react-group-scope': groupScope,
  'vanilla-saved-queries': savedQuery,
  'react-saved-queries': savedQuery,
  'react-knowledge-graph': { width: 1180 },
  'vanilla-investigations': {
    width: 705,
    ready: (page) => page.locator('[data-analysis="weighted-path"]').click()
  },
  'react-minimap-appearance': {
    maxZoom: 0.6,
    async ready(page) {
      // Keep all five nodes in view and clear of the inset overview.
      await page.locator('.controls select').selectOption('graph')
      const zoom = page.getByRole('button', { name: /zoom out/i })
      await zoom.click()
      await zoom.click()
      await zoom.click()
    }
  },
  // A narrower stage fits the grid labels and keeps the layers demo's
  // screen-space marker near its world-space annotation.
  'performance-combined-quality': { width: 440 },
  'vanilla-layers': { width: 490, zoom: 2, cover: true },
  'vanilla-geographic-infrastructure': geographic,
  'react-geographic-infrastructure': geographic,
  'vanilla-team-lanes': {
    width: 850,
    async ready(page) {
      await page.locator('#direction').click()
      await page.locator('#graph[data-ready="true"]').waitFor()
    }
  },
  'vanilla-edge-bundling': {
    // One branch reveals the shared stems between the four clouds.
    width: 1010,
    ready: (page) => page.locator('#filter').click()
  },
  'vanilla-waterpipe': {
    width: 595,
    async ready(page) {
      // Separate the parallel links from the loopback and show a partial fill.
      await page.locator('#link').selectOption('wan')
      await page.locator('#utilization').fill('55')
      await page.evaluate(() =>
        window.waterpipeDemo.moveNode('core', -10, -120)
      )
      await page.locator('#fit').click()
    }
  },
  'vanilla-structural-layouts': {
    width: 455,
    ready: (page) => page.locator('#radial').click()
  },
  // The first example is the depot network. The second canvas is a
  // separate service platform with its own controls and unrelated routes.
  'vanilla-what-if': {
    width: 1120,
    surface: ['.outage-frame'],
    fullSurface: true,
    async ready(page) {
      await page
        .locator('[data-testid="route"]', { hasText: 'S → A → T' })
        .waitFor()
    }
  },
  'vanilla-local-groups': { ready: openLocalGroups },
  'react-local-groups': { ready: openLocalGroups },
  // Both importers load the same graph. Keep their XML editors outside the
  // crop so parallel arrows and the undirected peer remain readable.
  'vanilla-graphml': { width: 405 },
  'vanilla-gexf': { width: 405 },
  'vanilla-elk-layout': { width: 670 }
}

function surfaceBox(page, selectors) {
  return page.evaluate((selectors) => {
    const visible = (element) => {
      const rect = element.getBoundingClientRect()
      const style = getComputedStyle(element)
      return style.visibility !== 'hidden' &&
        style.display !== 'none' &&
        rect.width * rect.height > 0
        ? rect
        : undefined
    }
    let rects
    if (selectors) {
      rects = selectors.map((selector) => {
        const element = document.querySelector(selector)
        const rect = element && visible(element)
        if (!rect) throw new Error(`Surface ${selector} is not visible`)
        return rect
      })
    } else {
      const preferred = document.querySelector('#graph canvas')
      let best = preferred && visible(preferred)
      if (!best) {
        for (const element of document.querySelectorAll('canvas')) {
          const rect = visible(element)
          if (
            rect &&
            (!best || rect.width * rect.height > best.width * best.height)
          )
            best = rect
        }
      }
      if (!best) return undefined
      rects = [best]
    }
    const inset = 2
    const left = Math.max(0, Math.min(...rects.map((r) => r.left)))
    const top = Math.min(...rects.map((r) => r.top))
    const right = Math.min(
      document.documentElement.clientWidth,
      Math.max(...rects.map((r) => r.right))
    )
    const bottom = Math.max(...rects.map((r) => r.bottom))
    // Bring the surface into the viewport instead of a full-page capture,
    // which resizes the viewport and disturbs some demos.
    const before = scrollY
    scrollTo(0, before + top - 8)
    const shift = scrollY - before
    return {
      x: left + inset,
      y: top - shift + inset,
      width: right - left - 2 * inset,
      height: bottom - top - 2 * inset
    }
  }, selectors)
}

// Turns the wheel over the middle of the largest graph.
async function zoomIn(page, steps) {
  const box = await surfaceBox(page)
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  for (let step = 0; step < steps; step += 1) {
    await page.mouse.wheel(0, -60)
    await page.waitForTimeout(120)
  }
  await page.mouse.move(0, 0)
}

async function stableShot(page, clip) {
  let previous
  let same = 0
  const deadline = Date.now() + 20_000
  for (;;) {
    const shot = await page.screenshot({ clip, animations: 'disabled' })
    same = previous && shot.equals(previous) ? same + 1 : 0
    if (same >= 2 || Date.now() > deadline) return shot
    previous = shot
    await page.waitForTimeout(350)
  }
}

async function compose(
  composer,
  png,
  { maxZoom = MAX_ZOOM, fullSurface = false, cover = false },
  mode
) {
  const dataUrl = await composer.evaluate(
    async ({
      src,
      WIDTH,
      HEIGHT,
      DPR,
      MAX_ZOOM,
      PADDING,
      PANEL,
      fullSurface,
      cover
    }) => {
      const image = new Image()
      image.src = src
      await image.decode()
      const { width: w, height: h } = image
      const source = new OffscreenCanvas(w, h)
      const sctx = source.getContext('2d')
      sctx.drawImage(image, 0, 0)
      const pixels = sctx.getImageData(0, 0, w, h)
      const data = pixels.data

      // Background: most common colour on the surface edge.
      const counts = new Map()
      const sample = (x, y) => {
        const i = (y * w + x) * 4
        const key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2]
        counts.set(key, (counts.get(key) ?? 0) + 1)
      }
      for (let x = 0; x < w; x += 2) {
        sample(x, 0)
        sample(x, h - 1)
      }
      for (let y = 0; y < h; y += 2) {
        sample(0, y)
        sample(w - 1, y)
      }
      const key = [...counts].sort((a, b) => b[1] - a[1])[0][0]
      const bg = [(key >> 16) & 255, (key >> 8) & 255, key & 255]

      // Content bounds: pixels clearly different from the background,
      // ignoring a thin edge band where rounded host corners show through.
      const edge = 6 * DPR
      let minX = w,
        minY = h,
        maxX = -1,
        maxY = -1
      for (let y = edge; y < h - edge; y += 1) {
        for (let x = edge; x < w - edge; x += 1) {
          const i = (y * w + x) * 4
          const diff =
            Math.abs(data[i] - bg[0]) +
            Math.abs(data[i + 1] - bg[1]) +
            Math.abs(data[i + 2] - bg[2])
          if (diff > 36) {
            if (x < minX) minX = x
            if (x > maxX) maxX = x
            if (y < minY) minY = y
            if (y > maxY) maxY = y
          }
        }
      }
      if (maxX < 0) throw new Error('Surface is empty')

      // Uniform background for near-white surfaces.
      const luminance = (bg[0] + bg[1] + bg[2]) / 3
      const plain = luminance > 238 || luminance < 34
      const target = !fullSurface && plain ? PANEL : bg
      if (target !== bg) {
        for (let i = 0; i < data.length; i += 4) {
          const distance =
            Math.abs(data[i] - bg[0]) +
            Math.abs(data[i + 1] - bg[1]) +
            Math.abs(data[i + 2] - bg[2])
          const weight = Math.max(0, 1 - distance / 96)
          for (let c = 0; c < 3; c += 1)
            data[i + c] = Math.round(data[i + c] + (target[c] - bg[c]) * weight)
        }
        sctx.putImageData(pixels, 0, 0)
      }

      // 16:9 window around the content with uniform padding and a zoom cap.
      const pad = PADDING * DPR
      let winW = maxX - minX + 1 + 2 * pad
      let winH = maxY - minY + 1 + 2 * pad
      winW = Math.max(winW, (WIDTH / MAX_ZOOM) * DPR, winH * (16 / 9))
      winH = winW * (9 / 16)
      const cx = (minX + maxX) / 2
      const cy = (minY + maxY) / 2
      let sx = cx - winW / 2
      let sy = cy - winH / 2
      // Prefer real surface pixels over filled margins.
      if (winW <= w) sx = Math.min(Math.max(sx, 0), w - winW)
      if (winH <= h) sy = Math.min(Math.max(sy, 0), h - winH)

      const out = new OffscreenCanvas(WIDTH, HEIGHT)
      const octx = out.getContext('2d')
      octx.fillStyle = `rgb(${target.join(',')})`
      octx.fillRect(0, 0, WIDTH, HEIGHT)
      octx.imageSmoothingEnabled = true
      octx.imageSmoothingQuality = 'high'
      if (fullSurface) {
        winW = Math.max(w, h * (WIDTH / HEIGHT))
        sx = (w - winW) / 2
        sy = (h - winW * (HEIGHT / WIDTH)) / 2
      }
      if (cover) {
        winW = Math.min(w, h * (WIDTH / HEIGHT))
        sx = (w - winW) / 2
        sy = (h - winW * (HEIGHT / WIDTH)) / 2
      }
      const scale = WIDTH / winW
      octx.drawImage(
        source,
        0,
        0,
        w,
        h,
        -sx * scale,
        -sy * scale,
        w * scale,
        h * scale
      )
      const blob = await out.convertToBlob({
        type: 'image/webp',
        quality: 0.85
      })
      const bytes = new Uint8Array(await blob.arrayBuffer())
      let binary = ''
      for (const byte of bytes) binary += String.fromCharCode(byte)
      return btoa(binary)
    },
    {
      src: `data:image/png;base64,${png.toString('base64')}`,
      WIDTH,
      HEIGHT,
      DPR,
      MAX_ZOOM: maxZoom,
      fullSurface,
      cover,
      PADDING,
      PANEL: PANELS[mode]
    }
  )
  return Buffer.from(dataUrl, 'base64')
}

const browser = await chromium.launch({
  executablePath: process.env.GRAPHORA_CHROMIUM || undefined,
  args: [
    '--no-sandbox',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader'
  ]
})
const composerContext = await browser.newContext()
const composer = await composerContext.newPage()
await mkdir(new URL('dark/', outputDir), { recursive: true })

const selected = manifest.examples.filter(
  ({ id }) => ids.length === 0 || ids.includes(id)
)
const failures = []
for (const mode of ['light', 'dark']) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: DPR,
    colorScheme: mode,
    reducedMotion: 'reduce'
  })
  for (const example of selected) {
    const recipe = recipes[example.id] ?? {}
    const file = `${mode === 'dark' ? 'dark/' : ''}${example.id}.webp`
    const url = new URL(example.previewPath, `${base}/gallery/`).href
    const page = await context.newPage()
    page.setDefaultTimeout(15_000)
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    try {
      if (recipe.width)
        await page.setViewportSize({ width: recipe.width, height: 900 })
      const response = await page.goto(url, { waitUntil: 'load' })
      if (!response?.ok()) throw new Error(`HTTP ${response?.status()}`)
      if (recipe.css) await page.addStyleTag({ content: recipe.css })
      await page.evaluate(() => document.fonts.ready)
      await page.waitForSelector('canvas', { state: 'visible' })
      await recipe.ready?.(page)
      if (recipe.zoom) await zoomIn(page, recipe.zoom)
      await page.waitForTimeout(600)
      const box = await surfaceBox(page, recipe.surface)
      if (!box) throw new Error('No graph surface found')
      const png = await stableShot(page, box)
      const webp = await compose(composer, png, recipe, mode)
      await writeFile(new URL(file, outputDir), webp)
      if (errors.length) throw new Error(`Page errors: ${errors.join('; ')}`)
      console.log(`✓ ${file} (${webp.length} bytes)`)
    } catch (error) {
      failures.push(file)
      console.error(`✗ ${file}: ${error.message}`)
    } finally {
      await page.close()
    }
  }
  await context.close()
}
await browser.close()
console.log(
  `${selected.length * 2 - failures.length}/${selected.length * 2} previews written to ${fileURLToPath(outputDir)}`
)
if (failures.length) process.exitCode = 1
