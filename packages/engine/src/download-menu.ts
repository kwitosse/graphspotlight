import {
  exportGraphImage,
  exportGraphSvg,
  type GraphImageExport,
  type GraphRenderer,
  type GraphSvgExport,
  type GraphSvgExportOptions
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
/** Shapes take no memory for their pixels, so only the file size counts. */
const DRAWING = {
  ...PICTURE,
  maxDimension: 1_000_000,
  maxPixels: 1e12,
  maxElements: 250_000,
  maxBytes: 16_000_000,
  includeOmittedLabelCount: true
} as const
/** The most that an export allows. Some browsers allow less. */
const BITMAP = {
  ...PICTURE,
  maxDimension: 8192,
  maxPixels: 32_000_000
} as const

/**
 * The drawing with the names of all nodes and edges. Names keep their size, so
 * a larger scale makes room for those that would overlap.
 */
function drawAll(renderer: GraphRenderer): {
  readonly file: GraphSvgExport
  readonly options: GraphSvgExportOptions
} {
  let best: ReturnType<typeof drawAll> | undefined
  for (const scale of [1, 1.5, 2, 3]) {
    const options = { ...DRAWING, scale }
    let file: GraphSvgExport
    try {
      file = exportGraphSvg(renderer, options)
    } catch (error) {
      if (!(error instanceof RangeError)) throw error
      break
    }
    const { omittedLabelCount = 0 } = file
    if (!best || omittedLabelCount < best.file.omittedLabelCount!)
      best = { file, options }
    if (omittedLabelCount === 0) break
  }
  return best ?? { file: exportGraphSvg(renderer, PICTURE), options: PICTURE }
}

/** A picture as sharp and with as many names as the browser can make. */
function paintAll(renderer: GraphRenderer): GraphImageExport {
  const drawing = renderer.exportSvg && drawAll(renderer)
  const { width, height } = drawing?.file ?? { width: Infinity, height: 1 }
  // Text is still easy to read with one pixel for each point.
  const pixelRatio = [2, 1].find(
    (ratio) =>
      Math.max(width, height) * ratio <= BITMAP.maxDimension &&
      width * height * ratio ** 2 <= BITMAP.maxPixels
  )
  try {
    return exportGraphImage(renderer, {
      ...BITMAP,
      pixelRatio: 1,
      ...(pixelRatio && { pixelRatio, scale: drawing!.options.scale! })
    })
  } catch {
    return exportGraphImage(renderer, { ...PICTURE, pixelRatio: 2 })
  }
}

const FORMATS: readonly Format[] = [
  {
    type: 'png',
    method: 'exportImage',
    label: 'Download as PNG',
    draw: (renderer) => paintAll(renderer).dataUrl
  },
  {
    type: 'svg',
    method: 'exportSvg',
    label: 'Download as SVG',
    draw: (renderer) => drawAll(renderer).file.dataUrl
  },
  {
    type: 'pdf',
    method: 'exportSvg',
    label: 'Download as PDF',
    // Loads only when someone asks for it.
    draw: async (renderer, title) => {
      const { options } = drawAll(renderer)
      const { exportGraphPdf } = await import('@graphspotlight/renderer/pdf')
      return (await exportGraphPdf(renderer, { ...options, title })).blob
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
