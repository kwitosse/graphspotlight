import { useEffect, useMemo, useState } from 'react'
import { attachGraphLens } from '@graphspotlight/engine'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { Choice } from '../Example'
import { useLook } from './look'

const tones = ['blue', 'teal', 'violet', 'amber', 'red'] as const
const halls = ['Tools', 'Garden', 'Kitchen', 'Lamps', 'Paint']
const shelvesPerHall = 60

/** A warehouse: five halls with 60 shelves each, and carts between them. */
const graph = {
  nodes: halls.flatMap((hall, index) =>
    Array.from({ length: shelvesPerHall }, (_, shelf) => {
      // Turning by the golden angle fills a circle evenly.
      const distance = 34 * Math.sqrt(shelf + 0.5)
      const angle = shelf * 2.39996
      return {
        id: `${hall} ${shelf + 1}`,
        label: `${hall} ${shelf + 1}`,
        position: {
          x: (index - 2) * 480 + distance * Math.cos(angle),
          y: (index % 2 ? 300 : -200) + distance * Math.sin(angle)
        },
        attributes: { hall }
      }
    })
  ),
  edges: halls.flatMap((hall, index) =>
    Array.from({ length: shelvesPerHall - 1 }, (_, step) => {
      const shelf = step + 2
      const next = halls[(index + 1) % (halls.length - 1)]
      const target =
        step % 20 === 7
          ? `${next} ${shelf}`
          : `${hall} ${Math.floor(shelf / 3) + 1}`
      const source = `${hall} ${shelf}`
      return { id: `${source} to ${target}`, source, target, directed: false }
    })
  )
}
const sizes = { 2: '2 times', 4: '4 times', off: 'No lens' } as const
type Size = keyof typeof sizes

export function LensView() {
  const look = useLook()
  const [view, setView] = useState<GraphRef | null>(null)
  const [size, setSize] = useState<`${Size}`>('4')
  const styleRules = useMemo(
    () => ({
      nodes: halls.map((hall, index) => ({
        id: hall,
        when: ({ attributes }: { attributes: { hall?: unknown } }) =>
          attributes.hall === hall,
        appearance: { node: look.tones[tones[index]!] }
      }))
    }),
    [look]
  )
  useEffect(() => {
    const engine = view?.getEngine()
    if (!engine || size === 'off') return undefined
    return attachGraphLens(engine, { magnification: Number(size), size: 240 })
  }, [view, size])

  return (
    <>
      <div className="toolbar">
        <Choice
          label="Lens"
          options={Object.entries(sizes).map(([value, label]) => ({
            value: value as `${Size}`,
            label
          }))}
          value={size}
          onChange={setSize}
        />
      </div>
      <Graph
        className="surface"
        ariaLabel="Shelves of a warehouse"
        graph={graph}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        layout={null}
        onReady={setView}
        fitToViewOnLayout={{ padding: 24, extent: 'rendered' }}
      />
    </>
  )
}
