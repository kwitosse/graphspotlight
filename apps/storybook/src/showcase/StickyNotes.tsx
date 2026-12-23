import { useCallback, useMemo } from 'react'
import { Graph } from '@graphspotlight/react'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import { useLook, type Tone } from './look'

// A phone shows the board upright.
const upright = window.innerWidth < 600
const person = (id: string, x: number, y: number, tone: Tone = 'blue') => ({
  id,
  label: id,
  position: upright ? { x: y * 1.1, y: x } : { x, y },
  data: { tone }
})
const graph = {
  nodes: [
    person('Lord Ashby', 0, 0, 'red'),
    person('Mr Finch', -240, -90),
    person('Ivy Ashby', 60, -170),
    person('Dr Marlow', 270, -60),
    person('Mrs Bell', -150, 130),
    person('Tom Reed', 170, 130)
  ],
  edges: [
    ['Mr Finch', 'Lord Ashby', 'served dinner'],
    ['Ivy Ashby', 'Lord Ashby', 'niece'],
    ['Dr Marlow', 'Lord Ashby', 'owes money'],
    ['Mrs Bell', 'Lord Ashby', 'cooks for'],
    ['Tom Reed', 'Lord Ashby', 'rivals'],
    ['Dr Marlow', 'Tom Reed', 'chess partners'],
    ['Mr Finch', 'Mrs Bell', 'married']
  ].map(([source, target, label]) => ({
    id: source + ' ' + label,
    source,
    target,
    label,
    directed: false
  }))
}
/** Each note belongs to a node and sits a fixed distance away from it. */
const notes = [
  { on: 'Lord Ashby', text: 'Found in the library at 9 pm', x: -14, y: 130 },
  {
    on: 'Dr Marlow',
    text: 'No alibi. Ask about the pills!',
    x: upright ? -128 : 98,
    y: upright ? 0 : -48
  },
  {
    on: 'Mr Finch',
    text: 'Heard a shot at 8:50',
    x: upright ? 98 : -92,
    y: -44
  }
]

export function StickyNotes() {
  const look = useLook()
  const rendererFactory = useCallback(() => {
    const renderer = new CanvasGraphRenderer<{ tone: Tone }>({
      labels: { edgeMinZoom: 0.7 }
    })
    const elements: HTMLElement[] = []
    renderer.addLayer({
      id: 'notes',
      type: 'html',
      input: 'pass-through',
      mount(root) {
        notes.forEach(({ text }, index) => {
          const note = document.createElement('div')
          note.textContent = text
          Object.assign(note.style, {
            position: 'absolute',
            width: '104px',
            padding: '14px 10px 12px',
            background: '#ffe27a',
            color: '#3d3000',
            font: '600 13px/1.3 "Segoe Print", "Bradley Hand", system-ui',
            boxShadow: '0 6px 12px -4px rgb(0 0 0 / 0.35)',
            rotate: ['-4deg', '3deg', '-2deg'][index]
          })
          elements[index] = note
          root.append(note)
        })
      },
      // Runs on every frame, so a note follows its node while it moves.
      update(_root, { snapshot, worldToScreen, viewport }) {
        notes.forEach(({ on, x, y }, index) => {
          const node = snapshot.nodes.find(({ id }) => id === on)
          if (!node) return
          const point = worldToScreen(node.position)
          const zoom = Math.max(0.75, Math.min(1.25, viewport.zoom))
          elements[index].style.transform =
            `translate(${point.x + x * zoom}px, ${point.y + y * zoom}px) ` +
            `translate(-50%, -50%) scale(${zoom})`
        })
      }
    })
    return renderer
  }, [])

  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'person',
          appearance: ({ data }: { data?: { tone: Tone } }) => ({
            node: { ...look.tones[data!.tone], radius: 26 }
          })
        }
      ],
      edges: [
        {
          id: 'connection',
          appearance: { label: { fontSize: 12, fontWeight: '400' } }
        }
      ]
    }),
    [look]
  )
  return (
    <Graph
      className="surface"
      ariaLabel="Suspects in the Ashby case"
      graph={graph}
      graphUpdatePolicy="preserve"
      theme={look.theme}
      interactionStyles={look.interactionStyles}
      styleRules={styleRules}
      rendererFactory={rendererFactory}
      fitToViewOnLayout={{
        extent: 'rendered',
        padding: upright
          ? { top: 50, right: 24, bottom: 24, left: 24 }
          : { top: 40, right: 90, bottom: 24, left: 90 }
      }}
    />
  )
}
