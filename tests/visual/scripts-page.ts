// Runs in the browser: one text as a label, and as an element that the browser
// lays out by itself.
import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createLabelParts,
  DEFAULT_RENDER_THEME,
  GRAPHORA_STYLE_ATTRIBUTE as STYLE,
  layoutLabelText
} from '@graphspotlight/renderer'

import { hasNear } from './pixels'

export interface ScriptText {
  /** A list: each second text is bold. */
  readonly text: string | readonly string[]
  readonly maxWidth?: number
  /** Breaks only between words, as labels do in Korean. */
  readonly keepWords?: boolean
}

const font = { fontFamily: 'sans-serif', fontSize: 24, lineHeight: 36 }
const host = document.querySelector<HTMLElement>('#graph')!

const whole = (text: ScriptText['text']) =>
  typeof text === 'string' ? text : text.join('')
const styleOf = (text: ScriptText['text']) =>
  typeof text === 'string'
    ? {}
    : {
        parts: createLabelParts(
          text.map((part, at) => ({
            text: part,
            ...(at % 2 ? { fontWeight: '700' } : {})
          }))
        )
      }

function drawLabel({ text, maxWidth }: ScriptText): void {
  host.replaceChildren()
  createGraphEngine({
    graph: {
      nodes: [
        {
          id: 'node',
          label: whole(text),
          position: { x: 0, y: -60 },
          attributes: {
            [STYLE]: { fill: '#ffffff', stroke: '#ffffff', radius: 2 }
          }
        }
      ],
      edges: []
    },
    renderer: new CanvasGraphRenderer({ labels: { haloWidth: 0 } }),
    viewport: {
      width: host.clientWidth,
      height: host.clientHeight,
      center: { x: 0, y: 0 },
      zoom: 1,
      minZoom: 0.1,
      maxZoom: 8
    },
    styleRules: {
      nodes: [{ id: 'parts', appearance: () => ({ label: styleOf(text) }) }]
    },
    theme: {
      label: { ...font, fill: '#000000', maxWidth, maxLines: 8 }
    }
  }).mount(host)
}

function element({ text, maxWidth, keepWords }: ScriptText): HTMLElement {
  const box = document.createElement('div')
  for (const [at, part] of [text].flat().entries()) {
    const span = box.appendChild(document.createElement('span'))
    span.textContent = part
    if (at % 2) span.style.fontWeight = '700'
  }
  box.dir = 'auto'
  Object.assign(box.style, {
    position: 'absolute',
    left: '20px',
    top: '100px',
    width: `${maxWidth ?? 500}px`,
    font: `400 ${font.fontSize}px/${font.lineHeight}px ${font.fontFamily}`,
    fontWeight: String(DEFAULT_RENDER_THEME.label.fontWeight),
    textAlign: 'center',
    wordBreak: keepWords ? 'keep-all' : 'normal',
    overflowWrap: 'anywhere',
    color: '#000000'
  })
  host.replaceChildren(box)
  return box
}

/** The lines of the text in the browser, found by the place of each letter. */
function browserLines(script: ScriptText): string[] {
  const letters = element(script).firstChild!.firstChild as Text
  const lines: string[] = []
  let last = -Infinity
  for (const { segment, index } of new Intl.Segmenter().segment(letters.data)) {
    const range = document.createRange()
    range.setStart(letters, index)
    range.setEnd(letters, index + segment.length)
    const { top, height } = range.getBoundingClientRect()
    const middle = top + height / 2
    if (/\S/u.test(segment) && middle > last + font.lineHeight / 2) {
      lines.push('')
      last = middle
    }
    lines[lines.length - 1] += segment
  }
  return lines.map((line) => line.trim())
}

function labelLines({ text, maxWidth }: ScriptText): string[] {
  const context = document.createElement('canvas').getContext('2d')!
  const { fontWeight } = DEFAULT_RENDER_THEME.label
  context.font = `${fontWeight} ${font.fontSize}px ${font.fontFamily}`
  const style = { ...DEFAULT_RENDER_THEME.label, ...font, maxWidth }
  return layoutLabelText(whole(text), style, (part) =>
    context.measureText(part)
  ).lines.map((line) => line.text)
}

/** The drawn part of a picture. */
async function ink(url: string): Promise<ImageData> {
  const image = new Image()
  image.src = url
  await image.decode()
  const canvas = new OffscreenCanvas(image.width, image.height)
  const context = canvas.getContext('2d')!
  context.drawImage(image, 0, 0)
  const { data } = context.getImageData(0, 0, image.width, image.height)
  let left = image.width,
    top = image.height,
    right = 0,
    bottom = 0
  for (let y = 0; y < image.height; y++)
    for (let x = 0; x < image.width; x++) {
      const at = (y * image.width + x) * 4
      if (Math.min(data[at], data[at + 1], data[at + 2]) > 160) continue
      left = Math.min(left, x)
      right = Math.max(right, x + 1)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y + 1)
    }
  // A pixel around it, for the comparison with the pixels beside.
  return context.getImageData(
    left - 1,
    top - 1,
    right - left + 2,
    bottom - top + 2
  )
}

/** Share of the ink that is missing in the other picture. */
async function compare(one: string, two: string) {
  const a = await ink(one)
  const b = await ink(two)
  let drawn = 0
  let different = 0
  for (const [from, to] of [
    [a, b],
    [b, a]
  ])
    for (let y = 0; y < from.height; y++)
      for (let x = 0; x < from.width; x++) {
        const at = (y * from.width + x) * 4
        const color = from.data.subarray(at, at + 3)
        if (Math.min(...color) > 160) continue
        drawn++
        if (!hasNear(from, to, x, y)) different++
      }
  return {
    different: different / drawn,
    sizes: [a.width - b.width, a.height - b.height]
  }
}

const api = {
  drawLabel,
  drawElement: (script: ScriptText) => void element(script),
  browserLines,
  labelLines,
  compare
}
declare global {
  interface Window {
    scripts: typeof api
  }
}
window.scripts = api
