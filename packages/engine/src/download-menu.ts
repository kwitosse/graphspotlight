import {
  exportGraphImage,
  exportGraphSvg,
  type GraphRenderer
} from '@graphspotlight/renderer'

import type { GraphMenuItem } from './context-menu-entries.js'
import type { GraphMenuTarget } from './graph-context-menu.js'
import type { GraphEngine } from './graph-engine.js'

export interface GraphDownloadMenuTexts {
  /** Defaults to `Download as PNG`. */
  readonly png?: string
  /** Defaults to `Download as SVG`. */
  readonly svg?: string
}

export interface GraphDownloadMenuOptions {
  /** The name of the file, without its ending. Defaults to `graph`. */
  readonly fileName?: string
  /** Translate the texts. */
  readonly labels?: GraphDownloadMenuTexts
}

/** The whole graph with a small margin, smaller if it would be too large. */
const PICTURE = { scope: 'graph', scale: 'fit', padding: 24 } as const

const FORMATS = [
  {
    type: 'png',
    method: 'exportImage',
    label: 'Download as PNG',
    draw: (renderer: GraphRenderer) =>
      exportGraphImage(renderer, { ...PICTURE, pixelRatio: 2 })
  },
  {
    type: 'svg',
    method: 'exportSvg',
    label: 'Download as SVG',
    draw: (renderer: GraphRenderer) => exportGraphSvg(renderer, PICTURE)
  }
] as const

/**
 * Entries for a context menu that save a picture of the whole graph as a file.
 * They show on the background, so a menu can always add them. What people hid or
 * filtered out is not in the picture, and neither is HTML around the graph.
 */
export function getDownloadMenuItems<NodeData, EdgeData>(
  engine: GraphEngine<NodeData, EdgeData>,
  target: GraphMenuTarget<NodeData, EdgeData>,
  { fileName = 'graph', labels = {} }: GraphDownloadMenuOptions = {}
): readonly GraphMenuItem[] {
  const { renderer } = engine['state']
  if (
    target.type !== 'canvas' ||
    !renderer ||
    engine.snapshot().nodes.length === 0
  )
    return []
  return FORMATS.filter(({ method }) => renderer[method]).map(
    ({ type, label, draw }) => ({
      label: labels[type] ?? label,
      onSelect() {
        const link = document.createElement('a')
        link.href = draw(renderer as GraphRenderer).dataUrl
        link.download = `${fileName}.${type}`
        link.click()
      }
    })
  )
}
