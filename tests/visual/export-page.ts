// Runs in the browser: draws a scene and compares its exports with the screen.
import { createGraphEngine, type GraphEngine } from '@graphspotlight/engine'
import type {
  GraphRenderer,
  OnDemandCanvasGraphRenderer
} from '@graphspotlight/renderer'
import { createGraphRenderer } from '@graphspotlight/renderer-webgl'
import { exportGraphPdf, type GraphPdfFont } from '@graphspotlight/renderer/pdf'
import { getDocument, type PDFDocumentProxy } from 'pdfjs-dist'
// @ts-expect-error It has no types.
import * as pdfWorker from 'pdfjs-dist/build/pdf.worker.mjs'

import type { ExportSceneName } from './export-scene-names'
import { exportScenes, FONT } from './export-scenes'
import { hasNear } from './pixels'

// pdf.js then parses on this page, without a second script.
Object.assign(globalThis, { pdfjsWorker: pdfWorker })

export type ExportFormat = 'png' | 'svg' | 'pdf'

const host = document.querySelector<HTMLElement>('#graph')!
let renderer: GraphRenderer
let engine: GraphEngine
const fonts: GraphPdfFont[] = []

/** Every machine then draws the same letters, on the screen and in a PDF. */
async function useFont(base64: string, weight: number): Promise<void> {
  const response = await fetch(`data:font/ttf;base64,${base64}`)
  const data = await response.arrayBuffer()
  const face = new FontFace(FONT, data, { weight: String(weight) })
  document.fonts.add(await face.load())
  fonts.push({ data, family: FONT, weight })
}

/**
 * Some machines move the parts of letters to whole pixels, differently on a
 * canvas than in an SVG. Exact letters leave only what the export changes.
 */
const context2d = CanvasRenderingContext2D.prototype
for (const method of ['fillText', 'strokeText', 'measureText'] as const) {
  const original = context2d[method] as (...args: unknown[]) => unknown
  Object.assign(context2d, {
    [method](this: CanvasRenderingContext2D, ...args: unknown[]) {
      // Each time, because a new canvas size resets it.
      this.textRendering = 'geometricPrecision'
      return original.apply(this, args)
    }
  })
}

/** Resolves after the first frame. There is nothing to export before it. */
async function draw(
  name: ExportSceneName,
  backend: 'canvas' | 'webgl'
): Promise<void> {
  const scene = exportScenes[name]
  const { theme } = scene.options
  const label = { fontFamily: FONT, fontWeight: '400' }
  const zoom = scene.zoom ?? 1
  renderer = createGraphRenderer({
    renderer: backend,
    ...(scene.visuals && { visuals: scene.visuals })
  })
  if (scene.crossings && backend === 'canvas')
    (renderer as OnDemandCanvasGraphRenderer).setEdgeCrossings(scene.crossings)
  engine = createGraphEngine({
    ...scene.options,
    renderer,
    theme: { ...theme, label, edgeLabel: label },
    viewport: {
      width: host.clientWidth,
      height: host.clientHeight,
      center: { x: 0, y: 0 },
      zoom,
      minZoom: 0.1,
      maxZoom: 8
    }
  })
  const drawn = new Promise<void>((resolve) => {
    const stop = engine.onLifecycle('render:after', () => {
      stop()
      resolve()
    })
  })
  engine.mount(host)
  if (scene.layers)
    for (const layer of scene.layers(engine))
      (renderer as OnDemandCanvasGraphRenderer).addLayer(layer)
  await drawn
}

async function svgPicture(svg: string, ratio: number): Promise<string> {
  const image = new Image()
  image.src = `data:image/svg+xml,${encodeURIComponent(
    svg.replace('<svg ', '<svg text-rendering="geometricPrecision" ')
  )}`
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = image.width * ratio
  canvas.height = image.height * ratio
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL()
}

/** The view as this format shows it, as a picture with the pixels of the screen. */
async function exported(format: ExportFormat): Promise<string> {
  const options = { scope: 'viewport' } as const
  const ratio = devicePixelRatio
  if (format === 'png')
    // An explicit ratio paints again instead of copying the screen.
    return renderer.exportImage!({ ...options, pixelRatio: ratio }).dataUrl
  if (format === 'svg') {
    const { svg } = renderer.exportSvg!({
      ...options,
      unsupportedVisuals: 'raster'
    })
    return svgPicture(svg, ratio)
  }
  const canvas = document.createElement('canvas')
  canvas.width = host.clientWidth * ratio
  canvas.height = host.clientHeight * ratio
  const context = canvas.getContext('2d')!
  const { blob } = await exportGraphPdf(renderer, {
    ...options,
    fonts
  })
  const pdf = getDocument({ data: await blob.arrayBuffer() })
  const page = await (await pdf.promise).getPage(1)
  // pdf.js skips pixels when it makes pictures smaller. The browser does not.
  const large = document.createElement('canvas')
  large.width = canvas.width * 3
  large.height = canvas.height * 3
  // pdf.js would make an opaque canvas. Some machines smooth text in color
  // there, but never on the canvas of a graph.
  large.getContext('2d')
  const { width } = page.getViewport({ scale: 1 })
  await page.render({
    canvas: large,
    viewport: page.getViewport({ scale: large.width / width })
  }).promise
  context.imageSmoothingQuality = 'high'
  context.drawImage(large, 0, 0, canvas.width, canvas.height)
  await pdf.destroy()
  return canvas.toDataURL()
}

/** One PDF page at this many pixels per point. */
async function pdfPage(
  pdf: PDFDocumentProxy,
  number: number,
  scale: number
): Promise<HTMLCanvasElement> {
  const page = await pdf.getPage(number)
  const viewport = page.getViewport({ scale })
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(viewport.width)
  canvas.height = Math.round(viewport.height)
  canvas.getContext('2d')
  await page.render({ canvas, viewport }).promise
  return canvas
}

/** The pages of a PDF, glued together at their overlap, and the single page. */
async function glued() {
  const options = { scope: 'viewport', fonts } as const
  const margin = 20
  const overlap = 10
  const scale = 2
  const parts = await exportGraphPdf(renderer, {
    ...options,
    pages: {
      format: { width: 240, height: 200 },
      orientation: 'landscape',
      margin,
      overlap
    }
  })
  const whole = await exportGraphPdf(renderer, options)
  const read = async (blob: Blob) =>
    getDocument({ data: await blob.arrayBuffer() }).promise
  const single = await pdfPage(await read(whole.blob), 1, scale)
  const inner = {
    width: (parts.width - 2 * margin) * scale,
    height: (parts.height - 2 * margin) * scale
  }
  const step = {
    x: inner.width - overlap * scale,
    y: inner.height - overlap * scale
  }
  const canvas = document.createElement('canvas')
  canvas.width = single.width
  canvas.height = single.height
  const context = canvas.getContext('2d')!
  // The drawing is in the middle of all pages.
  context.translate(
    (single.width - inner.width - (parts.columns - 1) * step.x) / 2,
    (single.height - inner.height - (parts.rows - 1) * step.y) / 2
  )
  const pdf = await read(parts.blob)
  for (let index = 0; index < pdf.numPages; index++)
    context.drawImage(
      await pdfPage(pdf, index + 1, scale),
      margin * scale,
      margin * scale,
      inner.width,
      inner.height,
      (index % parts.columns) * step.x,
      Math.floor(index / parts.columns) * step.y,
      inner.width,
      inner.height
    )
  return {
    pages: pdf.numPages,
    single: single.toDataURL(),
    glued: canvas.toDataURL()
  }
}

async function pixels(url: string): Promise<ImageData> {
  const image = new Image()
  image.src = url
  await image.decode()
  const canvas = new OffscreenCanvas(image.width, image.height)
  const context = canvas.getContext('2d')!
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0)
  return context.getImageData(0, 0, canvas.width, canvas.height)
}

/** Share of the drawn pixels that differ clearly, and a picture of them. */
async function compare(one: string, two: string) {
  const [a, b] = [await pixels(one), await pixels(two)]
  const { width, height } = a
  if (b.width !== width || b.height !== height)
    throw new Error(`Sizes differ: ${width}×${height}, ${b.width}×${b.height}.`)
  const marked = new ImageData(width, height)
  let drawn = 0
  let different = 0
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4
      const isDrawn = [a, b].some(({ data }) =>
        [0, 1, 2].some(
          (channel) => Math.abs(data[at + channel] - data[channel]) > 8
        )
      )
      if (!isDrawn) continue
      drawn++
      const differs = !hasNear(a, b, x, y) || !hasNear(b, a, x, y)
      if (differs) different++
      marked.data.set(differs ? [220, 0, 0, 255] : [0, 0, 0, 50], at)
    }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d')!.putImageData(marked, 0, 0)
  return {
    share: drawn === 0 ? 1 : different / drawn,
    marked: canvas.toDataURL()
  }
}

const api = { useFont, draw, exported, svgPicture, glued, compare }
declare global {
  interface Window {
    exportCheck: typeof api
  }
}
window.exportCheck = api
