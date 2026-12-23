import { useMemo, useState } from 'react'
import { Graph } from '@graphspotlight/react'
import { useLook } from './look'

// Only names and what belongs together. No node has a position.
const family = {
  'Indo-European': ['Germanic', 'Romance', 'Celtic', 'Greek'],
  Germanic: ['English', 'German', 'Dutch', 'Swedish'],
  Romance: ['Spanish', 'French', 'Italian', 'Romanian'],
  Celtic: ['Irish', 'Welsh']
}
const slavic = {
  'Indo-European': [...family['Indo-European'], 'Slavic'],
  Slavic: ['Polish', 'Czech', 'Ukrainian', 'Bulgarian']
}

function graphOf(tree: Record<string, string[]>) {
  const names = new Set(Object.entries(tree).flat(2))
  return {
    nodes: [...names].map((id) => ({ id, label: id })),
    edges: Object.entries(tree).flatMap(([source, members]) =>
      members.map((target) => ({ id: target, source, target, directed: false }))
    )
  }
}
const small = graphOf(family)
const large = graphOf({ ...family, ...slavic })
const fit = { padding: 32, extent: 'rendered', maxZoom: 1.4 } as const

export function LanguageFamily() {
  const look = useLook()
  const [more, setMore] = useState(false)
  const styleRules = useMemo(
    () => ({
      nodes: [
        {
          id: 'language',
          appearance: { node: { ...look.tones.gray, radius: 14 } }
        },
        {
          id: 'family',
          when: ({ id }: { id: string | number }) => id in family,
          appearance: { node: { ...look.tones.blue, radius: 24 } }
        },
        {
          id: 'added',
          when: ({ id }: { id: string | number }) =>
            id === 'Slavic' || slavic.Slavic.includes(String(id)),
          appearance: (node: { id: string | number }) => ({
            node: {
              ...look.tones.amber,
              radius: node.id === 'Slavic' ? 24 : 14
            }
          })
        }
      ]
    }),
    [look]
  )
  const graph = more ? large : small

  return (
    <>
      <div className="toolbar">
        <label>
          <input
            type="checkbox"
            checked={more}
            onChange={(event) => setMore(event.target.checked)}
          />
          Add the Slavic languages
        </label>
      </div>
      <Graph
        className="surface"
        ariaLabel="Languages and their families"
        graph={graph}
        theme={look.theme}
        interactionStyles={look.interactionStyles}
        styleRules={styleRules}
        fitToViewOnLayout={fit}
      />
      <p className="status" role="status">
        {graph.nodes.length} names, all placed automatically.
      </p>
    </>
  )
}
