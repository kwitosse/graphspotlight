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
  /** Defaults to `Download as PDF`. */
  readonly pdf?: string
}

export interface GraphDownloadMenuOptions {
  /** The name of the file, without its ending. Defaults to `graph`. */
  readonly fileName?: string
  /** Translate the texts. */
  readonly labels?: GraphDownloadMenuTexts
}

interface Format {
  readonly type: keyof GraphDownloadMenuTexts
  readonly method: 'exportImage' | 'exportSvg'
  readonly label: string
  /** Returns the address of the file, or the file itself. */
  draw(
    renderer: GraphRenderer,
    fileName: string
  ): string | Promise<string | Blob>
}

/** The whole graph with a small margin, smaller if it would be too large. */
const PICTURE = { scope: 'graph', scale: 'fit', padding: 24 } as const

const FORMATS: readonly Format[] = [
  {
    type: 'png',
    method: 'exportImage',
    label: 'Download as PNG',
    draw: (renderer) =>
      exportGraphImage(renderer, { ...PICTURE, pixelRatio: 2 }).dataUrl
  },
  {
    type: 'svg',
    method: 'exportSvg',
    label: 'Download as SVG',
    draw: (renderer) => exportGraphSvg(renderer, PICTURE).dataUrl
  },
  {
    type: 'pdf',
    method: 'exportSvg',
    label: 'Download as PDF',
    // Loads only when someone asks for it.
    draw: async (renderer, title) => {
      const { exportGraphPdf } = await import('@graphspotlight/renderer/pdf')
      return (await exportGraphPdf(renderer, { ...PICTURE, title })).blob
    }
  }
]

function save(file: string | Blob, name: string): void {
  const link = document.createElement('a')
  link.href = typeof file === 'string' ? file : URL.createObjectURL(file)
  link.download = name
  link.click()
  // The browser has started to read the file by then.
  if (typeof file !== 'string')
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}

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
        const name = `${fileName}.${type}`
        const file = draw(renderer as GraphRenderer, fileName)
        if (typeof file === 'string') save(file, name)
        else void file.then((loaded) => save(loaded, name))
      }
    })
  )
}
