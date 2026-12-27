import {
  createCircularLayout,
  createDendrogramLayout,
  createRadialLayout,
  type GraphLayout
} from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import { useState } from 'react'

// Invented members of an amateur orchestra, by section.
const sections = `
Strings: Ada, Bruno, Clara, Dario, Emilia, Farid, Greta, Hugo, Ines, Jonas, Kira, Leo
Woodwinds: Mara, Nils, Olga, Pablo, Quentin, Rosa, Samir, Tilda
Brass: Ugo, Vera, Willem, Xenia, Yusuf, Zoe
Percussion: Anton, Bettina, Carlos, Dunja
Choir: Edda, Fabian, Gloria, Henrik, Ivana, Jakob`

const edges = sections
  .trim()
  .split('\n')
  .flatMap((line) => {
    const [section, members] = line.split(': ')
    return [
      { id: section!, source: 'Orchestra', target: section! },
      ...members!
        .split(', ')
        .map((name) => ({ id: name, source: section!, target: name }))
    ]
  })
const graph = {
  nodes: ['Orchestra', ...edges.map(({ target }) => target)].map((id) => ({
    id,
    label: id
  })),
  edges
}

const layouts: Record<string, GraphLayout> = {
  Circle: createCircularLayout(),
  Rings: createRadialLayout({ rootId: 'Orchestra' }),
  Dendrogram: createDendrogramLayout({ shape: 'radial' }),
  Row: createDendrogramLayout({ direction: 'TB' })
}
const themes = {
  below: { edge: { arrow: { end: false } } },
  outside: {
    edge: { arrow: { end: false } },
    label: { placement: 'outside' }
  }
} as const

export function Orchestra() {
  const [layout, setLayout] = useState('Circle')
  const [outside, setOutside] = useState(true)
  return (
    <>
      <div className="catalog-controls">
        <label>
          Layout{' '}
          <select
            value={layout}
            onChange={(event) => setLayout(event.target.value)}
          >
            {Object.keys(layouts).map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={outside}
            onChange={(event) => setOutside(event.target.checked)}
          />{' '}
          Names outside
        </label>
      </div>
      <Graph
        key={`${layout} ${outside}`}
        graph={graph}
        layout={layouts[layout]}
        theme={outside ? themes.outside : themes.below}
        ariaLabel="Members of the orchestra"
        style={{ width: '100%', height: 620 }}
      />
    </>
  )
}
