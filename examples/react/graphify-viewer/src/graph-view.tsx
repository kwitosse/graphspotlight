import type { OverviewGroups } from '@graphspotlight/analytics'
import type { GraphStyleRules } from '@graphspotlight/engine'
import {
  Graph,
  GraphControls,
  GraphDetails,
  GraphFilter,
  GraphLoading,
  GraphSearch,
  type GraphFilterFacet
} from '@graphspotlight/react'
import {
  GRAPHORA_DARK_THEME,
  GRAPHORA_LIGHT_THEME
} from '@graphspotlight/renderer'
import { useDarkMode } from '../../repo-map/src/hooks'
import {
  OUTSIDE,
  type CodeEdge,
  type CodeGraph,
  type CodeNode
} from './read-graph'

const facets: GraphFilterFacet<CodeNode, CodeEdge>[] = [
  { label: 'Relation', edgeValue: ({ data }) => data?.relation },
  { label: 'Kind', nodeValue: ({ data }) => data?.kind }
]
// Edges that graphify concluded itself are dashed.
const styleRules: GraphStyleRules<CodeNode, CodeEdge> = {
  edges: [
    {
      id: 'inferred',
      appearance: ({ data }) =>
        data?.found === false ? { edge: { strokeDash: [5, 4] } } : {}
    }
  ]
}

export function CodeGraphView({
  name,
  graph,
  overview
}: {
  name: string
  graph: CodeGraph['graph']
  overview: OverviewGroups
}) {
  const dark = useDarkMode()
  return (
    <Graph
      className="graph"
      graph={graph}
      {...overview}
      collapseOnClick
      highlightNeighbors
      theme={dark ? GRAPHORA_DARK_THEME : GRAPHORA_LIGHT_THEME}
      styleRules={styleRules}
      ariaLabel={`Code graph of ${name}`}
    >
      <GraphSearch openGroups />
      <GraphFilter facets={facets} defaultHidden={{ Kind: [OUTSIDE] }} />
      <GraphDetails openGroups />
      <GraphControls />
      <GraphLoading />
    </Graph>
  )
}
