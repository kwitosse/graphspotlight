// Runs in Node.js: draws the scenes of export-scenes.ts without a browser.
import {
  renderGraphToImage,
  renderGraphToSvg,
  type GraphServerCanvas,
  type GraphServerFont
} from '@graphspotlight/engine/server'

import type { ExportSceneName } from './export-scene-names'
import { exportScenes, FONT } from './export-scenes'

export async function drawScene(
  name: ExportSceneName,
  canvas: GraphServerCanvas,
  fonts: readonly GraphServerFont[],
  pixelRatio: number
) {
  const { options, visuals, crossings, layers, zoom = 1 } = exportScenes[name]
  const label = { fontFamily: FONT, fontWeight: '400' }
  const scene = {
    ...options,
    graph: options.graph!,
    theme: { ...options.theme, label, edgeLabel: label },
    visuals,
    crossings,
    layers,
    fonts,
    width: 640,
    height: 480,
    viewport: { center: { x: 0, y: 0 }, zoom }
  }
  return {
    png: await renderGraphToImage({ ...scene, canvas, pixelRatio }),
    svg: await renderGraphToSvg({ ...scene, canvas }),
    /** Without images and without visuals that only draw on Canvas. */
    plainSvg: await renderGraphToSvg(scene)
  }
}
