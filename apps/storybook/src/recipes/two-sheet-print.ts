import { createGraphEngine } from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  createViewport,
  worldToScreen
} from '@graphspotlight/renderer'

const tile = { width: 320, height: 208, zoom: 1 } as const
const sheets = [
  { number: 1, name: 'West', center: { x: -160, y: 0 }, margin: 'right' },
  { number: 2, name: 'East', center: { x: 160, y: 0 }, margin: 'left' }
] as const

const graph = {
  nodes: [
    { id: 'intake', label: 'Intake', position: { x: -128, y: -48 } },
    { id: 'dispatch', label: 'Dispatch', position: { x: 128, y: -48 } },
    { id: 'log', label: 'Log', position: { x: -128, y: 48 } },
    { id: 'archive', label: 'Archive', position: { x: 128, y: 48 } }
  ],
  edges: [
    {
      id: 'handoff-east',
      source: 'intake',
      target: 'dispatch',
      directed: true
    },
    { id: 'return-west', source: 'archive', target: 'log', directed: true },
    { id: 'local-west', source: 'intake', target: 'log', directed: true },
    { id: 'local-east', source: 'dispatch', target: 'archive', directed: true }
  ]
}

const stylesheet = `
  @page { size: 210mm 148mm; margin: 12mm }
  html, body { margin: 0; color: #142b36; font: 14px system-ui, sans-serif }
  .sheet { box-sizing: border-box; width: 608px; margin: 0 auto; padding: 16px 0 }
  .sheet h1 { font-size: 22px; margin: 0 0 4px }
  .sheet p { margin: 0 0 14px }
  .diagram { position: relative; height: ${tile.height}px }
  .diagram svg { display: block; margin: 0 auto; overflow: hidden; outline: 1px solid #8b9ba3 }
  .continuation {
    box-sizing: border-box; position: absolute; transform: translateY(-50%);
    width: 144px; padding: 0 7px; color: #142b36; font-size: 12px
  }
  .continuation span { display: block }
  .left { left: 0; text-align: right }
  .right { right: 0; text-align: left }
  @media screen { .sheet + .sheet { border-top: 1px solid #8b9ba3 } }
  @media print { .sheet:not(:last-child) { break-after: page } }
`

/** Create a self-contained print document from two adjacent viewport SVG exports. */
export function createTwoSheetPrintDocument(host: Document): string {
  const output = host.implementation.createHTMLDocument('Two-sheet graph print')
  output.documentElement.lang = 'en'
  const charset = output.createElement('meta')
  charset.setAttribute('charset', 'utf-8')
  const style = output.createElement('style')
  style.textContent = stylesheet
  output.head.prepend(charset)
  output.head.append(style)

  const scratch = host.createElement('div')
  Object.assign(scratch.style, {
    position: 'fixed',
    left: '-10000px',
    top: '0',
    width: tile.width + 'px',
    height: tile.height + 'px',
    visibility: 'hidden'
  })
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    graph,
    renderer,
    theme: {
      backgroundColor: '#f8fafc',
      node: {
        radius: 16,
        fill: '#cce6ea',
        stroke: '#145c64',
        strokeWidth: 1.5
      },
      edge: { stroke: '#526570', strokeWidth: 2 },
      label: { fontSize: 13 }
    },
    styleRules: {
      edges: [
        {
          id: 'eastbound',
          when: ({ id }) => id === 'handoff-east',
          appearance: { edge: { stroke: '#126954' } }
        },
        {
          id: 'westbound',
          when: ({ id }) => id === 'return-west',
          appearance: { edge: { stroke: '#8c412e' } }
        }
      ]
    }
  })

  const positions = new Map(
    graph.nodes.map(({ id, position }) => [id, position])
  )
  host.body.append(scratch)
  try {
    engine.mount(scratch)
    for (const sheet of sheets) {
      const viewport = createViewport({ ...tile, center: sheet.center })
      engine.setViewport(viewport)
      engine.render()
      const exported = renderer.exportSvg({
        scope: 'viewport',
        layers: 'none',
        unsupportedVisuals: 'error'
      })
      if (exported.width !== tile.width || exported.height !== tile.height)
        throw new Error('The print viewport changed size.')

      const section = output.createElement('section')
      section.className = 'sheet'
      section.id = 'sheet-' + sheet.number
      const title = output.createElement('h1')
      title.textContent = 'Sheet ' + sheet.number + ' of 2 · ' + sheet.name
      const scale = output.createElement('p')
      scale.textContent = 'Fixed scale · 1 graph unit = 1 CSS px'
      section.append(title, scale)

      const diagram = output.createElement('div')
      diagram.className = 'diagram'
      const svg = new DOMParser().parseFromString(exported.svg, 'image/svg+xml')
      if (svg.querySelector('parsererror, script, foreignObject, image'))
        throw new Error('Expected a standalone vector drawing.')
      const image = output.importNode(svg.documentElement, true)
      image.setAttribute('role', 'img')
      image.setAttribute('aria-label', sheet.name + ' graph viewport')
      diagram.append(image)
      const other = sheet.number === 1 ? 2 : 1
      const ownsX = (x: number) => (sheet.number === 1 ? x < 0 : x >= 0)
      for (const edge of graph.edges) {
        const source = positions.get(edge.source)!
        const target = positions.get(edge.target)!
        if (ownsX(source.x) === ownsX(target.x)) continue
        // The two cut edges in this fixture are horizontal, so their rendered
        // centerline meets the seam at the endpoints' shared world y.
        if (source.y !== target.y)
          throw new Error('Expected a horizontal cut edge.')
        const direction = ownsX(source.x) ? 'Outgoing to' : 'Incoming from'
        const link = output.createElement('a')
        link.className = 'continuation ' + sheet.margin
        link.href = '#sheet-' + other
        link.style.top = worldToScreen(viewport, { x: 0, y: source.y }).y + 'px'
        const id = output.createElement('strong')
        id.textContent = edge.id
        const destination = output.createElement('span')
        destination.textContent = direction + ' sheet ' + other
        link.append(id, destination)
        diagram.append(link)
      }
      section.append(diagram)
      output.body.append(section)
    }
    return '<!doctype html>' + output.documentElement.outerHTML
  } finally {
    engine.destroy()
    scratch.remove()
  }
}
