import { useMemo, useRef, useState } from 'react'
import {
  captureSavedView,
  restoreSavedView,
  type SavedView
} from '@graphspotlight/engine'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { useLook, type Tone } from './look'

/** From cocoa farm to shop shelf: tone, x, y and where it goes next. */
const chain: Record<string, [Tone, number, number, string]> = {
  'Kumasi farms': ['teal', -380, -130, 'Port of Tema'],
  'Sunyani farms': ['teal', -400, -30, 'Port of Tema'],
  'Soubré farms': ['teal', -390, 90, 'Port of Abidjan'],
  'Daloa farms': ['teal', -330, 170, 'Port of Abidjan'],
  'Port of Tema': ['blue', -240, -80, 'Port of Hamburg, Port of Antwerp'],
  'Port of Abidjan': ['blue', -210, 80, 'Port of Antwerp'],
  'Port of Hamburg': ['blue', -40, -120, 'Roastery'],
  'Port of Antwerp': ['blue', -20, 60, 'Roastery, Cocoa press'],
  Roastery: ['violet', 110, -50, 'Chocolate factory'],
  'Cocoa press': ['violet', 120, 130, 'Chocolate factory'],
  'Chocolate factory': ['violet', 230, 40, 'Warehouse'],
  Warehouse: ['amber', 330, -60, 'Berlin shop, Vienna shop, Online shop'],
  'Berlin shop': ['amber', 440, -150, ''],
  'Vienna shop': ['amber', 470, -20, ''],
  'Online shop': ['amber', 430, 110, '']
}
/** Use the height of a phone and the width of a desktop. */
const [wide, tall] = innerWidth < 600 ? [0.45, 2] : [1, 1.3]
const graph = {
  nodes: Object.entries(chain).map(([id, [tone, x, y]]) => ({
    id,
    label: id,
    position: { x: x * wide, y: y * tall },
    attributes: { tone }
  })),
  edges: Object.entries(chain).flatMap(([source, [, , , next]]) =>
    next
      .split(', ')
      .filter(Boolean)
      .map((target) => ({ id: source + ' to ' + target, source, target }))
  )
}
type Saved = { name: string; image: string; view: SavedView }

const examples = [
  {
    name: 'Cocoa farms',
    ids: ['Soubré farms', 'Port of Abidjan'],
    x: -300,
    y: 10
  },
  { name: 'Shops', ids: ['Warehouse'], x: 380, y: -30 }
]

export function SaveViews() {
  const look = useLook()
  const [view, setView] = useState<GraphRef | null>(null)
  const [list, setList] = useState<Saved[]>([])
  const saved = useRef(list)
  const update = (next: Saved[]) => setList((saved.current = next))
  const styleRules = useMemo(
    () => ({
      nodes: Object.entries(look.tones).map(([tone, node]) => ({
        id: tone,
        when: ({ attributes }: { attributes: { tone?: unknown } }) =>
          attributes.tone === tone,
        appearance: { node }
      }))
    }),
    [look]
  )

  /** The camera, node positions and selection as plain JSON, plus a picture. */
  function capture(api: GraphRef, name: string): Saved {
    api.render()
    return {
      name,
      view: captureSavedView(api.getEngine()!),
      image: api.exportImage({ pixelRatio: 0.5 })!.dataUrl
    }
  }
  function open(api: GraphRef, { view: state }: Saved) {
    restoreSavedView(api.getEngine()!, state)
  }
  /** Begin with two saved views. A new color theme needs new pictures. */
  function start(api: GraphRef) {
    setView(api)
    const known = saved.current.length
      ? saved.current
      : examples.map(({ name, ids, x, y }) => {
          const zoom = Math.min(1.5, api.getViewport()!.width / 560)
          api.setViewport({ zoom, center: { x: x * wide, y: y * tall } })
          api.setSelection({ selectedNodeIds: ids })
          return capture(api, name)
        })
    update(
      known.map((entry) => {
        open(api, entry)
        return capture(api, entry.name)
      })
    )
    api.clearSelection()
    api.fitToView({ padding: 32, extent: 'rendered' })
  }

  return (
    <div className="split">
      <Graph
        className="surface"
        ariaLabel="Supply chain of a chocolate bar"
        graph={graph}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        onReady={start}
      />
      <aside>
        <h2>Saved views</h2>
        <ul className="plain" style={{ display: 'grid', gap: '0.75rem' }}>
          {list.map((entry) => (
            <li key={entry.name}>
              <button
                type="button"
                onClick={() => open(view!, entry)}
                style={{ width: '100%', padding: '0.4rem', textAlign: 'start' }}
              >
                <img
                  src={entry.image}
                  alt=""
                  style={{
                    display: 'block',
                    width: '100%',
                    height: '7rem',
                    objectFit: 'cover'
                  }}
                />
                {entry.name}
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          data-primary
          style={{ width: '100%', marginBlockStart: '0.75rem' }}
          onClick={() =>
            update([...list, capture(view!, 'My view ' + (list.length - 1))])
          }
        >
          Save this view
        </button>
      </aside>
    </div>
  )
}
