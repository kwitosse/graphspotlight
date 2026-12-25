import { useState } from 'react'
import {
  neo4jToGraph,
  neo4jValue,
  type Neo4jGraph,
  type Neo4jGraphOptions,
  type Neo4jGraphResult,
  type Neo4jIssue,
  type Neo4jNodeData,
  type Neo4jNodeInfo,
  type Neo4jQueryApiData,
  type Neo4jRelationshipData,
  type Neo4jRelationshipInfo,
  type Neo4jResult,
  type Neo4jValue
} from '@graphspotlight/adapter-neo4j'
import {
  Graph,
  GraphControls,
  type GraphStyleRules
} from '@graphspotlight/react'

// An invented research database, in the shape of the Neo4j Query API.
const node = (id: number, label: string, name: string) => ({
  elementId: `4:demo:${id}`,
  labels: [label],
  properties: { name, joined: { low: 2010 + id, high: 0 } }
})
const nodes = [
  node(0, 'Person', 'Amara Lindqvist'),
  node(1, 'Paper', 'Cooler streets'),
  node(2, 'Person', 'Noor Castellanos'),
  node(3, 'Topic', 'Street trees'),
  node(4, 'Paper', 'Roofs that breathe'),
  node(5, 'Person', 'Henrik Tanaka'),
  node(6, 'Topic', 'Green roofs')
]
const relationships = (
  [
    [0, 'WROTE', 1],
    [2, 'WROTE', 1],
    [1, 'ABOUT', 3],
    [2, 'WROTE', 4],
    [5, 'WROTE', 4],
    [4, 'ABOUT', 6]
  ] as const
).map(([from, type, to], index) => ({
  elementId: `5:demo:${index}`,
  type,
  startNodeElementId: `4:demo:${from}`,
  endNodeElementId: `4:demo:${to}`,
  properties: {}
}))

/** Stands in for `MATCH (n)-[r]-(m) WHERE elementId(n) = $id`. */
function neighborsOf(id: string, withNodes: boolean): Neo4jResult {
  const data: Neo4jQueryApiData = {
    fields: ['r', 'ends'],
    values: relationships
      .filter((r) => [r.startNodeElementId, r.endNodeElementId].includes(id))
      .map((r) => [
        r,
        nodes.filter(
          ({ elementId }) =>
            withNodes &&
            [r.startNodeElementId, r.endNodeElementId].includes(elementId)
        )
      ])
  }
  return { data }
}

const colors: Record<string, string> = {
  Person: '#2563eb',
  Paper: '#b45309',
  Topic: '#047857'
}
const styleRules: GraphStyleRules<Neo4jNodeData, Neo4jRelationshipData> = {
  nodes: [
    {
      id: 'label-color',
      appearance: ({ data }) => ({
        node: { fill: colors[data?.labels[0] ?? ''] ?? '#94a3b8' }
      })
    }
  ]
}
const texts: Neo4jGraphOptions = {
  nodeLabel: ({ labels, properties }: Neo4jNodeInfo) =>
    String(properties.name ?? labels[0]),
  relationshipLabel: ({ type }: Neo4jRelationshipInfo) => type.toLowerCase()
}
const first: Neo4jGraph = neo4jToGraph([{ n: nodes[1] }], texts).graph
const describe = (issue: Neo4jIssue) => issue.message

export function ResearchGraph() {
  const [graph, setGraph] = useState(first)
  const [withNodes, setWithNodes] = useState(true)
  const [status, setStatus] = useState('Click a node.')

  function expand(id: string) {
    const result: Neo4jGraphResult = neo4jToGraph(neighborsOf(id, withNodes), {
      ...texts,
      addTo: graph
    })
    setGraph(result.graph)
    const joined: Neo4jValue = neo4jValue(
      nodes.find(({ elementId }) => elementId === id)?.properties.joined
    )
    setStatus(
      `In the database since ${String(joined)}. ${result.graph.nodes.length} nodes. ${result.issues.map(describe).join(' ')}`
    )
  }

  return (
    <>
      <label>
        <input
          type="checkbox"
          checked={!withNodes}
          onChange={(event) => setWithNodes(!event.target.checked)}
        />{' '}
        Return only relationships
      </label>
      <Graph
        graph={graph}
        graphUpdatePolicy="preserve"
        followNewNodes
        styleRules={styleRules}
        onNodeClick={({ nodeId }) => expand(String(nodeId))}
        ariaLabel="Research database"
        style={{ width: '100%', height: 420 }}
      >
        <GraphControls />
      </Graph>
      <p role="status">{status}</p>
    </>
  )
}
