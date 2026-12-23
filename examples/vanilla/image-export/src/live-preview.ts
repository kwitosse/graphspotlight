import type { RawGraph } from '@graphspotlight/core'
import type { GraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  GRAPHORA_STYLE_ATTRIBUTE,
  type CanvasGraphRenderer
} from '@graphspotlight/renderer'

import type { ExportFrameOptions } from '../../../shared/export-frame.js'

const green = '#0f766e'
const violet = '#4f46e5'
const orange = '#c2410c'

const stop = (id: string, x: number, y: number, fill: string) => ({
  id,
  label: id,
  position: { x, y },
  attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { fill } }
})

/** How olive oil gets from the groves to the shops. */
export const groveGraph: RawGraph = {
  nodes: [
    stop('Hill grove', -210, -130, green),
    stop('River grove', -210, 0, green),
    stop('Old grove', -210, 130, green),
    stop('Stone mill', 0, -70, violet),
    stop('New mill', 0, 70, violet),
    stop('Market', 210, -130, orange),
    stop('Bistro', 210, 0, orange),
    stop('Web shop', 210, 130, orange)
  ],
  edges: [
    ['Hill grove', 'Stone mill'],
    ['River grove', 'Stone mill'],
    ['River grove', 'New mill'],
    ['Old grove', 'New mill'],
    ['Stone mill', 'Market'],
    ['Stone mill', 'Bistro'],
    ['New mill', 'Bistro'],
    ['New mill', 'Web shop']
  ].map(([source, target]) => ({
    id: `${source}-${target}`,
    source: source!,
    target: target!,
    directed: true
  }))
}

export const grovePoster: Pick<
  ExportFrameOptions,
  'title' | 'subtitle' | 'legend' | 'source'
> = {
  title: 'From grove to shop',
  subtitle: 'Arrows follow the olive oil.',
  legend: [
    { label: 'Groves', color: green, shape: 'circle' },
    { label: 'Mills', color: violet, shape: 'circle' },
    { label: 'Shops', color: orange, shape: 'circle' }
  ],
  source: 'Made with GraphSpotlight'
}

const formats = [
  ['PNG', '#export-graph'],
  ['SVG', '#export-svg'],
  ['With title and legend', '#export-framed']
] as const

/** Exports again after each choice and each move, and shows the file. */
export function showLiveExport<N, E>(
  surface: HTMLElement,
  engine: GraphEngine<N, E>,
  renderer: CanvasGraphRenderer<N, E>
): () => void {
  const image = document.querySelector<HTMLImageElement>('#exported-image')!
  const bar = document.createElement('div')
  bar.className = 'export-bar'
  const size = document.createElement('p')
  size.setAttribute('role', 'status')
  const choice = document.createElement('div')
  choice.className = 'export-choice'
  choice.setAttribute('role', 'group')
  choice.setAttribute('aria-label', 'File format')
  let current: (typeof formats)[number] = formats[0]
  const run = () => {
    for (const button of Array.from(choice.children))
      button.setAttribute(
        'aria-pressed',
        String(button.textContent === current[0])
      )
    document.querySelector<HTMLButtonElement>(current[1])!.click()
  }
  for (const format of formats) {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = format[0]
    button.addEventListener('click', () => {
      current = format
      run()
    })
    choice.append(button)
  }
  const report = () => {
    const type = current[0] === 'SVG' ? 'SVG' : 'PNG'
    size.textContent = `${type}, ${image.naturalWidth} × ${image.naturalHeight} pixels`
  }
  image.addEventListener('load', report)
  bar.append(size, choice, document.querySelector('#download-image')!)
  document.querySelector('main')!.append(bar)
  const detachInput = attachGraphInput(surface, engine, renderer, {
    onDragEnd: run
  })
  const theme = new MutationObserver(run)
  theme.observe(document.documentElement, {
    attributeFilter: ['data-graphora-theme']
  })
  run()
  return () => {
    theme.disconnect()
    image.removeEventListener('load', report)
    detachInput()
  }
}
