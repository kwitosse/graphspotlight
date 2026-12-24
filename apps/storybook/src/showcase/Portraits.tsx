import { useCallback, useMemo } from 'react'
import { Graph } from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  createCanvasImageCache,
  type CanvasImageAsset,
  type CanvasNodeVisual
} from '@graphspotlight/renderer'
import { useLook, type Tone } from './look'

// Small drawn faces keep the example self-contained. Use your photo URLs here.
const face = (
  sky: string,
  skin: string,
  hair: string,
  shirt: string,
  long = false
) =>
  'data:image/svg+xml,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 80 80">` +
      `<rect width="80" height="80" fill="${sky}"/>` +
      `<path d="M${long ? '20 60V34a20 20 0 0 1 40 0v26z' : '23 40V34a17 17 0 0 1 34 0v6z'}" fill="${hair}"/>` +
      `<path d="M10 84a30 24 0 0 1 60 0z" fill="${shirt}"/>` +
      `<rect x="34" y="46" width="12" height="16" rx="6" fill="${skin}"/>` +
      `<circle cx="40" cy="38" r="15" fill="${skin}"/>` +
      `<path d="M25 36a15 16 0 0 1 30 0q-12 1-17-8q-4 7-13 8z" fill="${hair}"/>` +
      `<g fill="#33272a"><circle cx="34.5" cy="39" r="1.6"/><circle cx="45.5" cy="39" r="1.6"/></g>` +
      `<path d="M35 45q5 4 10 0" fill="none" stroke="#33272a" stroke-width="1.6" stroke-linecap="round"/></svg>`
  )
const person = (
  id: string,
  x: number,
  y: number,
  team: Tone,
  photo: string
) => ({ id, label: id, position: { x, y }, data: { team, photo } })
type Person = ReturnType<typeof person>['data']

const graph = {
  nodes: [
    person(
      'Mara',
      0,
      0,
      'violet',
      face('#d9ccff', '#f2c6a0', '#5b3423', '#6135a4', true)
    ),
    person(
      'Jonas',
      -170,
      -110,
      'blue',
      face('#cfe3ff', '#ffd9bd', '#d9a441', '#2855bb')
    ),
    person(
      'Amina',
      -230,
      60,
      'blue',
      face('#cfe3ff', '#8d5a3b', '#1d1512', '#3f7be0', true)
    ),
    person(
      'Kenji',
      -90,
      150,
      'blue',
      face('#cfe3ff', '#f0c9a4', '#17181c', '#1d3f8f')
    ),
    person(
      'Sofia',
      170,
      -110,
      'teal',
      face('#c4efe4', '#e9b48c', '#1f1a1a', '#0b7566', true)
    ),
    person(
      'Liam',
      250,
      50,
      'teal',
      face('#c4efe4', '#ffdcc4', '#b2502b', '#12a08b')
    ),
    person(
      'Zuri',
      100,
      150,
      'amber',
      face('#ffe2ab', '#6f4429', '#2a1a14', '#c97a00', true)
    ),
    person(
      'Noah',
      0,
      -170,
      'amber',
      face('#ffe2ab', '#f6cfae', '#7a7f88', '#955000')
    )
  ],
  edges: [
    ['Mara', 'Jonas'],
    ['Mara', 'Amina'],
    ['Mara', 'Kenji'],
    ['Mara', 'Sofia'],
    ['Mara', 'Liam'],
    ['Mara', 'Zuri'],
    ['Mara', 'Noah'],
    ['Jonas', 'Amina'],
    ['Amina', 'Kenji'],
    ['Sofia', 'Liam'],
    ['Noah', 'Sofia'],
    ['Zuri', 'Liam']
  ].map(([source, target]) => ({
    id: source + ' and ' + target,
    source,
    target,
    directed: false
  }))
}
const radius = 38
const teams = [
  ['Design', 'violet'],
  ['Engineering', 'blue'],
  ['Research', 'teal'],
  ['Marketing', 'amber']
] as const

export function Portraits() {
  const look = useLook()
  const rendererFactory = useCallback(() => {
    const renderer = new CanvasGraphRenderer<Person>({
      visuals: { node: () => portrait }
    })
    const cache = createCanvasImageCache()
    const photos = new Map<string, CanvasImageAsset>()
    for (const { data } of graph.nodes) {
      const photo = cache.acquire(data.photo)
      photo.subscribe(() => renderer.invalidateVisuals())
      photos.set(data.photo, photo)
    }
    const portrait: CanvasNodeVisual<Person> = {
      bounds: () => ({
        minX: -radius,
        minY: -radius,
        maxX: radius,
        maxY: radius
      }),
      draw(context, { node }) {
        const photo = photos.get(node.data!.photo)!.getState()
        context.beginPath()
        context.arc(0, 0, radius, 0, Math.PI * 2)
        context.fill()
        if (photo.status === 'ready') {
          context.save()
          context.clip()
          context.drawImage(
            photo.source,
            -radius,
            -radius,
            radius * 2,
            radius * 2
          )
          context.restore()
        }
        // The team color frames the picture.
        context.strokeStyle = node.style.stroke
        context.lineWidth = node.style.strokeWidth * 2
        context.beginPath()
        context.arc(0, 0, radius - context.lineWidth / 2, 0, Math.PI * 2)
        context.stroke()
      },
      hitTest: ({ x, y }) => Math.hypot(x, y) <= radius
    }
    return renderer
  }, [])

  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'team',
          appearance: ({ data }: { data?: Person }) => ({
            node: { ...look.tones[data!.team], radius }
          })
        }
      ]
    }),
    [look]
  )
  return (
    <>
      <div className="toolbar">
        <ul className="legend">
          {teams.map(([name, tone]) => (
            <li key={name}>
              <i
                style={{
                  color: look.tones[tone].stroke,
                  background: look.tones[tone].stroke
                }}
              />
              {name}
            </li>
          ))}
        </ul>
      </div>
      <Graph
        className="surface"
        ariaLabel="Who works together on the project"
        graph={graph}
        graphUpdatePolicy="preserve"
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        rendererFactory={rendererFactory}
        fitToViewOnLayout={{ padding: 28, extent: 'rendered' }}
      />
    </>
  )
}
