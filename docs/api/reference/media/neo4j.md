---
title: Show a Neo4j Graph in React
description: Turn Cypher query results into an interactive graph in React and load the neighbors of a node with a click.
---

# Show a Neo4j graph in React

Run a Cypher query on your server, turn the result into a graph and load more
neighbors when someone clicks a node.

```bash
npm install @graphspotlight/react @graphspotlight/adapter-neo4j neo4j-driver
```

`neo4j-driver` is only for the server.

## 1. Query on the server

Keep the password on the server. This one answers two questions: the first nodes,
and the neighbors of one node.

```ts
// server.ts
import { createServer } from 'node:http'
import neo4j from 'neo4j-driver'

const driver = neo4j.driver(
  process.env.NEO4J_URI!,
  neo4j.auth.basic(process.env.NEO4J_USER!, process.env.NEO4J_PASSWORD!)
)
const start = 'MATCH (n)-[r]->(m) RETURN n, r, m LIMIT 25'
const neighbors = `
  MATCH (n)-[r]-(m) WHERE elementId(n) = $id
  RETURN n, r, m LIMIT 50`

createServer(async (request, response) => {
  const id = new URL(request.url!, 'http://localhost').searchParams.get('id')
  try {
    const { records } = await driver.executeQuery(
      id ? neighbors : start,
      { id },
      { routing: neo4j.routing.READ }
    )
    response.setHeader('Content-Type', 'application/json')
    response.end(JSON.stringify(records.map((record) => record.toObject())))
  } catch (error) {
    console.error(error)
    response.writeHead(500).end()
  }
}).listen(3001)
```

`elementId` needs Neo4j 5 or newer. Send requests for `/api/graph` to this server,
for example with `server.proxy` in Vite.

## 2. Show the graph and expand on click

```tsx
// Neo4jExplorer.tsx
import { neo4jToGraph, type Neo4jGraph } from '@graphspotlight/adapter-neo4j'
import { Graph, GraphControls } from '@graphspotlight/react'
import { useEffect, useState } from 'react'

export function Neo4jExplorer() {
  const [graph, setGraph] = useState<Neo4jGraph>({ nodes: [], edges: [] })
  const [message, setMessage] = useState('')

  async function load(query = '') {
    try {
      const response = await fetch(`/api/graph${query}`)
      if (!response.ok) throw new Error(`Status ${response.status}`)
      const rows = await response.json()
      setGraph((current) => neo4jToGraph(rows, { addTo: current }).graph)
      setMessage('')
    } catch (error) {
      setMessage(`Could not load the graph. ${String(error)}`)
    }
  }
  useEffect(() => void load(), [])

  return (
    <>
      <Graph
        graph={graph}
        graphUpdatePolicy="preserve"
        followNewNodes
        tooltip
        onNodeClick={({ nodeId }) =>
          load(`?id=${encodeURIComponent(String(nodeId))}`)
        }
        style={{ height: 600 }}
      >
        <GraphControls />
      </Graph>
      <p role="status">{message}</p>
    </>
  )
}
```

- `addTo` merges the new rows. Nodes that are there already are not added again.
- `graphUpdatePolicy="preserve"` keeps them where they are and places the new ones
  next to their neighbors.
- `followNewNodes` moves the camera when new nodes are out of view.

To undo a step, save the graph or export it, continue with
[explore a graph step by step](./explore-step-by-step.md).

## Color nodes by label

`data.labels` holds all labels of a node and `data.properties` its properties:

```tsx
import type { Neo4jNodeData } from '@graphspotlight/adapter-neo4j'
import type { GraphStyleRules } from '@graphspotlight/react'

export const colorByLabel: GraphStyleRules<Neo4jNodeData> = {
  nodes: [
    {
      id: 'person',
      when: (node) => node.data?.labels.includes('Person') ?? false,
      appearance: { node: { fill: '#2563eb' } }
    }
  ]
}
```

Pass it as `styleRules={colorByLabel}`. [Color and size scales](../concepts/style-scales.md)
give every label its own color.

## What to return from Cypher

Return whole nodes, relationships or paths, in any column, list or map:

| Query                           | Result                                    |
| ------------------------------- | ----------------------------------------- |
| `RETURN n, r, m`                | All nodes and relationships               |
| `RETURN path`                   | Every step of the path                    |
| `RETURN collect(n), collect(r)` | The same, in lists                        |
| `RETURN r`                      | Edges between nodes that are "Not loaded" |
| `RETURN n.name, m.name`         | No graph, because these are only texts    |

Look at `issues` when something is missing:

```ts
import { neo4jToGraph, type Neo4jResult } from '@graphspotlight/adapter-neo4j'

export function readRows(rows: Neo4jResult) {
  const { graph, issues } = neo4jToGraph(rows)
  for (const issue of issues) console.warn(issue.message)
  return graph
}
```

`neo4jToGraph(rows, { missingNodes: 'skip' })` leaves out relationships whose nodes
are missing.

## Without the driver

The [Query API](https://neo4j.com/docs/query-api/current/) of Neo4j answers over
HTTP. Pass its JSON body to the same function:

```ts
import { neo4jToGraph } from '@graphspotlight/adapter-neo4j'

export async function query(url: string, authorization: string) {
  const response = await fetch(`${url}/db/neo4j/query/v2`, {
    method: 'POST',
    headers: {
      Authorization: authorization,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ statement: 'MATCH p = ()-->() RETURN p LIMIT 25' })
  })
  return neo4jToGraph(await response.json()).graph
}
```

A failed query throws the message of the database.

## Values

- Integers become numbers. Larger ones than JavaScript can count exactly stay text.
- Dates, times and durations become ISO 8601 text, such as `2024-02-09`.
- Points become `{ srid, x, y }`. For GPS positions, `x` is the longitude.

For a larger app with search, filters and paths, see the
[knowledge graph example](../../react/knowledge-graph/index.html).
