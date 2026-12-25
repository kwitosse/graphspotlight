import type { CanvasGraphLayer } from '@graphspotlight/renderer'
import type { Palette } from './colors'
import type { Bubble } from './pack'

/** What the layers draw. The map changes it and asks for a new frame. */
export interface FolderScene {
  files: readonly {
    path: string
    name: string
    x: number
    y: number
    r: number
    fill: string
  }[]
  /** Files that stand out. Null when all of them do. */
  bright: ReadonlySet<string> | null
  bubbles: readonly Bubble[]
  colors: Palette
  dimmed: boolean
  /** The labels of changed files, which need their room. */
  names: readonly {
    path: string
    text: string
    x: number
    y: number
    r: number
  }[]
}

/** The round areas behind the files. */
export function createFolderLayer(scene: FolderScene): CanvasGraphLayer {
  return {
    id: 'folders',
    type: 'canvas',
    order: 'background',
    coordinates: 'world',
    draw(context, { viewport }) {
      context.fillStyle = scene.colors.folder
      context.strokeStyle = scene.colors.folder
      context.lineWidth = 1 / viewport.zoom
      for (const { x, y, r } of scene.bubbles) {
        context.beginPath()
        context.arc(x, y, r, 0, Math.PI * 2)
        context.globalAlpha = 0.045
        context.fill()
        context.globalAlpha = 0.14
        context.stroke()
      }
    }
  }
}

/** File names inside circles that are large enough on the screen. */
export function createFileNames(scene: FolderScene): CanvasGraphLayer {
  return {
    id: 'file-names',
    type: 'canvas',
    order: 'decoration',
    draw(context, { viewport, worldToScreen }) {
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      const labelled = new Set(scene.names.map(({ path }) => path))
      for (const { path, name, x, y, r, fill } of scene.files) {
        const size = r * viewport.zoom
        // A label below the circle already says the name.
        if (size < 22 || labelled.has(path)) continue
        const at = worldToScreen({ x, y })
        if (
          at.x + size < 0 ||
          at.x - size > viewport.width ||
          at.y + size < 0 ||
          at.y - size > viewport.height
        )
          continue
        const fontSize = Math.min(15, Math.max(10.5, size / 4.4))
        context.font = `600 ${fontSize}px system-ui, sans-serif`
        const lines = wrap(context, name, size * 1.72)
        if (!lines) continue
        context.globalAlpha =
          scene.bright === null || scene.bright.has(path) ? 1 : 0.35
        context.fillStyle =
          scene.bright?.has(path) === false ? scene.colors.text : inkOn(fill)
        lines.forEach((line, index) =>
          context.fillText(
            line,
            at.x,
            at.y + (index - (lines.length - 1) / 2) * fontSize * 1.15
          )
        )
      }
    }
  }
}

/** Breaks a file name where its words end. Null when it needs more room. */
function wrap(
  context: CanvasRenderingContext2D,
  name: string,
  width: number
): string[] | null {
  const fits = (text: string) => context.measureText(text).width <= width
  if (fits(name)) return [name]
  const lines = ['']
  for (const word of name.split(/(?<=[-_])|(?=\.)|(?<=[a-z])(?=[A-Z])/)) {
    if (fits(lines.at(-1)! + word)) lines[lines.length - 1] += word
    else lines.push(word)
  }
  const used = lines.filter(Boolean)
  return used.length <= 3 && used.every(fits) ? used : null
}

/** Black or white, whichever is easier to read on a color. */
function inkOn(fill: string): string {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
    const value = parseInt(fill.slice(at, at + 2), 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return 1.05 / (light + 0.05) > (light + 0.05) / 0.053 ? '#ffffff' : '#0a1020'
}

/** Folder names sit on the upper edge of their circle, larger folders first. */
export function createFolderNames(scene: FolderScene): CanvasGraphLayer {
  return {
    id: 'folder-names',
    type: 'canvas',
    order: 'overlay',
    draw(context, { viewport, worldToScreen }) {
      const taken: [number, number, number, number][] = []
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      for (const { text, x, y, r } of scene.names) {
        context.font = '700 14px system-ui, sans-serif'
        const half = context.measureText(text).width / 2 + 6
        const at = worldToScreen({ x, y: y + r })
        taken.push([at.x - half, at.y - 2, at.x + half, at.y + 26])
      }
      const order = [...scene.bubbles].sort(
        (a, b) => a.depth - b.depth || b.r - a.r
      )
      for (const { x, y, r, label, depth } of order) {
        const size = r * viewport.zoom
        if (size < 26 || !label) continue
        const at = worldToScreen({ x, y: y - r })
        const fontSize = depth === 1 ? 13 : 11.5
        context.font = `${depth === 1 ? 650 : 550} ${fontSize}px system-ui, sans-serif`
        const text = shorten(context, label, Math.max(110, size * 1.7))
        if (!text) continue
        const half = context.measureText(text).width / 2 + 6
        const box: (typeof taken)[number] = [
          at.x - half,
          at.y - 10,
          at.x + half,
          at.y + 10
        ]
        if (
          box[2] < 0 ||
          box[0] > viewport.width ||
          box[3] < 0 ||
          box[1] > viewport.height ||
          taken.some(
            (other) =>
              box[0] < other[2] &&
              box[2] > other[0] &&
              box[1] < other[3] &&
              box[3] > other[1]
          )
        )
          continue
        taken.push(box)
        context.globalAlpha = scene.dimmed ? 0.75 : 0.92
        context.fillStyle = scene.colors.background
        context.beginPath()
        context.roundRect(box[0], box[1], half * 2, 20, 10)
        context.fill()
        context.globalAlpha = scene.dimmed ? 0.65 : 1
        context.fillStyle =
          depth === 1 ? scene.colors.text : scene.colors.folderText
        context.fillText(text, at.x, at.y + 0.5)
      }
    }
  }
}

/** Keeps the end of a long folder name, because that part tells more. */
function shorten(
  context: CanvasRenderingContext2D,
  label: string,
  width: number
): string | null {
  if (context.measureText(label).width <= width) return label
  const last = label.slice(label.lastIndexOf('/') + 1)
  for (let end = last.length; end >= 3; end--) {
    const text = end === last.length ? last : `${last.slice(0, end)}…`
    if (context.measureText(text).width <= width) return text
  }
  return null
}
