// Runs in the browser: draws one scene and compares two pictures of it.
import { createGraphEngine } from '@graphspotlight/engine'
import { createGraphRenderer } from '@graphspotlight/renderer-webgl'

import { hasNear } from './pixels'
import { scenes } from './scenes'

const host = document.querySelector<HTMLElement>('#graph')!

function draw(name: string, backend: 'canvas' | 'webgl'): string {
  const { graph, options } = scenes[name]
  const renderer = createGraphRenderer({ renderer: backend })
  const engine = createGraphEngine({
    graph,
    renderer,
    viewport: {
      width: host.clientWidth,
      height: host.clientHeight,
      center: { x: 0, y: 0 },
      zoom: 1,
      minZoom: 0.1,
      maxZoom: 8
    },
    ...options
  })
  engine.mount(host)
  exportPng = () =>
    renderer.exportImage!({ scope: 'viewport', pixelRatio: 1 }).dataUrl
  exportSvg = () => renderer.exportSvg!({ scope: 'viewport' }).dataUrl
  return 'getFrameReport' in renderer
    ? JSON.stringify(
        (renderer as { getFrameReport(): unknown }).getFrameReport()
      )
    : ''
}
let exportPng: () => string
let exportSvg: () => string

async function pixels(url: string): Promise<ImageData> {
  const image = new Image()
  image.src = url
  await image.decode()
  const canvas = new OffscreenCanvas(host.clientWidth, host.clientHeight)
  const context = canvas.getContext('2d')!
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return context.getImageData(0, 0, canvas.width, canvas.height)
}

/**
 * Share of the drawn pixels that differ clearly. A pixel counts as equal when
 * the other picture has its color at most one pixel away, because renderers
 * smooth edges differently.
 */
async function compare(one: string, two: string): Promise<number> {
  const [a, b] = [await pixels(one), await pixels(two)]
  const { width, height } = a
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
      if (!hasNear(a, b, x, y) || !hasNear(b, a, x, y)) different++
    }
  return drawn === 0 ? 1 : different / drawn
}

const api = {
  names: Object.keys(scenes),
  draw,
  compare,
  exportPng: () => exportPng(),
  exportSvg: () => exportSvg()
}
declare global {
  interface Window {
    visual: typeof api
  }
}
window.visual = api
