import { createHierarchicalLayout } from '@graphspotlight/layouts'
import {
  Graph,
  GraphDescription,
  GraphFilter,
  type GraphFilterFacet,
  type GraphRef,
  type GraphSummary
} from '@graphspotlight/react'
import { useState } from 'react'

interface Place {
  readonly kind: 'city' | 'village'
}
// Invented places along a river. Arrows show where the water flows.
const flows = [
  ['Springwell', 'Ashford'],
  ['Ashford', 'Millbrook'],
  ['Highmoor', 'Millbrook'],
  ['Millbrook', 'Easton'],
  ['Oakham', 'Easton'],
  ['Easton', 'Harborough'],
  ['Harborough', 'Sandy Bay']
]
const cities = new Set(['Ashford', 'Easton', 'Harborough'])
const river = {
  nodes: [...new Set(flows.flat())].map((id) => ({
    id,
    label: id,
    data: { kind: cities.has(id) ? 'city' : 'village' } as Place
  })),
  edges: flows.map(([source, target]) => ({
    id: `${source} to ${target}`,
    source: source!,
    target: target!,
    directed: true
  }))
}
const groups = [
  { id: 'coast', label: 'Coast', nodeIds: ['Harborough', 'Sandy Bay'] }
]
const facets: GraphFilterFacet<Place>[] = [
  { label: 'Place', nodeValue: ({ data }) => data?.kind }
]
const layout = createHierarchicalLayout({ direction: 'LR', rankSpacing: 140 })

const inGerman = ({
  nodeCount,
  edgeCount,
  groups,
  longestChain,
  hiddenNodeCount
}: GraphSummary) =>
  [
    `${nodeCount} Orte und ${edgeCount} Abschnitte.`,
    groups.length > 0 &&
      `Gruppen: ${groups.map(({ label, isClosed }) => `${label} (${isClosed ? 'geschlossen' : 'offen'})`).join(', ')}.`,
    longestChain &&
      `Der längste Weg führt in ${longestChain.steps} Schritten von ${longestChain.from} nach ${longestChain.to}.`,
    hiddenNodeCount > 0 && `${hiddenNodeCount} Orte sind ausgeblendet.`
  ]
    .filter(Boolean)
    .join(' ')
const hiddenInGerman = { text: inGerman }

export function RiverInWords() {
  const [view, setView] = useState<GraphRef<Place> | null>(null)
  const [isShown, setIsShown] = useState(true)
  const [isGerman, setIsGerman] = useState(false)

  return (
    <>
      <div style={{ display: 'flex', gap: 16, marginBottom: 12 }}>
        <label>
          <input
            type="checkbox"
            checked={isShown}
            onChange={(event) => setIsShown(event.target.checked)}
          />{' '}
          Show the text to everyone
        </label>
        <label>
          <input
            type="checkbox"
            checked={isGerman}
            onChange={(event) => setIsGerman(event.target.checked)}
          />{' '}
          In German
        </label>
      </div>
      <Graph
        graph={river}
        groups={groups}
        layout={layout}
        // Screen readers get a description even without `GraphDescription`.
        description={isGerman ? hiddenInGerman : true}
        ariaLabel="Places along the river"
        style={{ width: '100%', height: 480 }}
        onReady={setView}
      >
        <GraphFilter facets={facets} />
      </Graph>
      {isShown && (
        <GraphDescription
          view={view}
          className="description"
          text={isGerman ? inGerman : undefined}
          style={{ margin: '12px 0', maxWidth: '70ch' }}
        />
      )}
    </>
  )
}

/** The text can also sit in a corner of the graph. */
export function RiverWithCaption() {
  return (
    <Graph
      graph={river}
      layout={layout}
      ariaLabel="Places along the river, with a caption"
      style={{ width: '100%', height: 420 }}
    >
      <GraphDescription position="bottom-right" />
    </Graph>
  )
}
