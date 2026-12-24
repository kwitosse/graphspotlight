import { useEffect, useState } from 'react'
import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'

const stop = (label: string, x: number, y: number) => ({
  id: label,
  label,
  position: { x, y }
})
const colors = { red: '#bb2525', blue: '#2855bb', green: '#0b7566' }
interface Track {
  line: keyof typeof colors
}
const line = (name: Track['line'], ...stops: string[]) =>
  stops.slice(1).map((target, i) => ({
    id: stops[i] + target,
    source: stops[i],
    target,
    directed: false,
    data: { line: name }
  }))
const metro = {
  nodes: [
    stop('Airport', -450, -170),
    stop('Trade fair', -320, -170),
    stop('Stadium', -190, -90),
    stop('Old town', -70, 0),
    stop('Museum', 90, 0),
    stop('Opera', 210, -90),
    stop('University', 330, -170),
    stop('Zoo', 450, -170),
    stop('Harbor', -450, 150),
    stop('Fish market', -320, 150),
    stop('City hall', -190, 80),
    stop('Library', 210, 80),
    stop('Park', 330, 150),
    stop('Lake', 450, 150)
  ],
  edges: [
    ...line('red', 'Airport', 'Trade fair', 'Stadium', 'Old town'),
    ...line('red', 'Old town', 'Museum', 'Library', 'Park', 'Lake'),
    ...line('blue', 'Harbor', 'Fish market', 'City hall', 'Old town'),
    ...line('green', 'Museum', 'Opera', 'University', 'Zoo')
  ]
}
const page = { width: 520, height: 460 }

/** Two views of one graph, side by side and at the same scale. */
function drawPages(): string[] {
  const renderer = new CanvasGraphRenderer<unknown, Track>()
  const engine = createGraphEngine({
    graph: metro,
    renderer,
    theme: {
      backgroundColor: '#ffffff',
      node: { radius: 10, fill: '#ffffff', stroke: '#182741', strokeWidth: 3 },
      edge: { strokeWidth: 7 },
      label: { fontSize: 15, fontWeight: '600', fill: '#182741' }
    },
    styleRules: {
      edges: [
        {
          id: 'line-color',
          appearance: ({ data }: { data?: Track }) => ({
            edge: { stroke: colors[data!.line] }
          })
        }
      ]
    }
  })
  const canvas = document.createElement('div')
  canvas.style.cssText = `position:fixed;left:-9999px;width:${page.width}px;height:${page.height}px`
  document.body.append(canvas)
  engine.mount(canvas)
  const pages = [-1, 1].map((side) => {
    engine.setViewport({
      ...page,
      zoom: 1,
      center: { x: (side * page.width) / 2, y: 0 }
    })
    engine.render()
    return renderer.exportSvg({ scope: 'viewport' }).dataUrl
  })
  engine.destroy()
  canvas.remove()
  return pages
}

function print(pages: string[]) {
  const frame = document.createElement('iframe')
  frame.style.display = 'none'
  frame.srcdoc =
    '<style>@page { size: A5 landscape; margin: 8mm } body { margin: 0 } ' +
    'img { display: block; width: 100%; height: 95vh; break-after: page } ' +
    'img:last-child { break-after: auto }</style>' +
    pages.map((src) => `<img src="${src}">`).join('')
  frame.onload = () => frame.contentWindow!.print()
  document.body.append(frame)
}

export function TwoPages() {
  const [pages, setPages] = useState<string[]>([])
  useEffect(() => setPages(drawPages()), [])

  return (
    <>
      <div className="toolbar">
        <button type="button" onClick={() => print(pages)}>
          Print both pages
        </button>
      </div>
      <div
        className="surface"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 20,
          padding: 20
        }}
      >
        {pages.map((src, index) => (
          <img
            key={index}
            src={src}
            alt={`Page ${index + 1} of the metro map`}
            style={{
              minWidth: 0,
              maxHeight: '100%',
              flex: '0 1 auto',
              boxShadow: '0 2px 12px rgb(16 25 50 / 22%)'
            }}
          />
        ))}
      </div>
    </>
  )
}
