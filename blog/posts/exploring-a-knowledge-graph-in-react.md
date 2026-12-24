---
title: Exploring a knowledge graph in React without drawing all of it
description: Start with one node, load neighbors on demand, merge them by ID, and show people what is still missing.
date: 2026-12-23
topic: Data loading
cover: /blog/media/exploring-a-knowledge-graph-in-react/cover.webp
coverAlt: A highlighted path runs from the paper Wild bees above the fifth floor through Amara Lindqvist and another paper to the dataset Night air transects.
---

The first attempt at showing a graph database usually queries everything and
draws it. The result is known as a hairball. This is one with only 57 nodes and
169 relationships:

![57 nodes with crossing lines between them and no readable names.](/blog/media/exploring-a-knowledge-graph-in-react/everything-loaded.webp 'Our whole sample database. Zoomed out far enough to fit, it has no room for names. All data is invented.')

A better layout helps a little. The larger problem is that the picture answers no
question. Most people arrive with one: who wrote this, what does it depend on,
how are these two connected? They need one node and a way to continue from there.

This post builds that. The pictures come from our
[knowledge graph example](/react/knowledge-graph/index.html), a React app over a
small, invented research database of papers, people, topics, datasets and
institutes.

## Ask the database for one step

The whole exploration needs three questions: which node to start with, which
nodes match a search, and what is next to a given node. In Cypher for Neo4j 5,
the third one is:

```cypher
MATCH (root)-[relationship]-(node)
WHERE elementId(root) = $id
WITH node, collect(DISTINCT relationship) AS relationships
RETURN node, relationships, COUNT { (node)--() } AS degree
ORDER BY degree DESC
LIMIT 50
```

Two details do most of the work. `collect` returns one row per neighbor, even if
several relationships lead to it. `degree` counts all relationships of that
neighbor in the database, including those you are not loading now.

Run this on your server. A database password in browser code is readable by
anyone who opens the page, and a browser that can send Cypher can send any
Cypher. The server should accept an ID, check that this user may see the node,
pass the ID as a parameter and return plain JSON.

## Show what is missing

A partly loaded graph can mislead. A person with one line looks like someone who
wrote one paper, when four more relationships were simply never loaded.

`degree` fixes that. Subtract the relationships already loaded from it and show
the rest on the node as **+4**. The number counts relationships, not nodes, and
it can fall without anyone expanding that node. In the sample, "A shared
vocabulary for urban green" starts at +6. Loading the neighbors of its author
Amara Lindqvist brings in the "wrote" relationship between them, and the badge
drops to +5.

![A paper surrounded by its ten neighbors with badges from +3 to +10. The menu of the topic Street trees offers to load 7 more relationships.](/blog/media/exploring-a-knowledge-graph-in-react/load-more-menu.webp 'The start of the example. Each badge counts relationships that are not loaded yet.')

## Merge by ID

People expand the same node twice, and two nodes share neighbors. If every
response is appended to an array, duplicates appear at once. Give each node and
relationship the ID it has in the database, and treat a response as an upsert:
known IDs are updated, new ones are added, and everything else stays.

This component does so with GraphSpotlight, our MIT-licensed graph library,
which is in public alpha:

```sh
npm install @graphspotlight/react @graphspotlight/core
```

```tsx [KnowledgeExplorer.tsx]
import { useMemo, useState, useSyncExternalStore } from 'react'
import {
  createGraphStore,
  createNeighborLoader,
  snapshotToRawGraph,
  type RawGraph
} from '@graphspotlight/core'
import { Graph } from '@graphspotlight/react'

interface Entity {
  /** All relationships in the database, loaded or not. */
  degree: number
}

async function fetchNeighbors(id: string, signal: AbortSignal) {
  const response = await fetch(`/api/neighbors?id=${encodeURIComponent(id)}`, {
    signal
  })
  if (!response.ok) throw new Error(`Neighbors failed: ${response.status}`)
  return (await response.json()) as RawGraph<Entity>
}

export function KnowledgeExplorer({ start }: { start: RawGraph<Entity> }) {
  const [store] = useState(() => createGraphStore<Entity>(start))
  const [selected, setSelected] = useState<string>()
  const [error, setError] = useState('')
  const loader = useMemo(
    () =>
      createNeighborLoader({
        store,
        transport: ({ nodeId, signal }) =>
          fetchNeighbors(String(nodeId), signal)
      }),
    [store]
  )

  const version = useSyncExternalStore(
    (changed) => store.on('graph:changed', changed),
    () => store.getVersion()
  )
  const graph = useMemo(() => {
    const { nodes, edges } = snapshotToRawGraph(store.snapshot())
    return {
      nodes: nodes.map((node) => {
        const missing =
          (node.data?.degree ?? 0) - store.getIncidentEdges(node.id).length
        return missing > 0
          ? { ...node, label: `${node.label} +${missing}` }
          : node
      }),
      edges
    }
  }, [store, version])

  async function expand(id: string) {
    const result = await loader.load(id)
    setError(result.status === 'error' ? String(result.error) : '')
  }

  return (
    <>
      <Graph
        graph={graph}
        graphUpdatePolicy="preserve"
        style={{ height: 480 }}
        ariaLabel="Knowledge graph"
        onSelectionChange={({ selectedNodeIds: [id] }) =>
          setSelected(id === undefined ? undefined : String(id))
        }
      />
      <button
        type="button"
        disabled={selected === undefined}
        onClick={() => selected && void expand(selected)}
      >
        Load neighbors
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  )
}
```

`createNeighborLoader` passes an abort signal to the request, returns the
running request if the same node is asked for again, and merges the response in
one step. In the sample, loading the first paper adds 10 nodes. Loading it again
adds none and updates those 10. With `graphUpdatePolicy="preserve"`, nodes that
are already on screen keep their positions and new ones appear next to their
neighbors.

An upsert has limits you should know about:

- It never removes anything. A relationship deleted in the database stays on
  screen until you start over.
- A record replaces the old one completely. If one endpoint returns fewer
  properties than another, the later response wins and the rest is lost.
- `elementId` is convenient, but Neo4j
  [does not guarantee](https://neo4j.com/docs/cypher-manual/current/functions/scalar/)
  that it means the same element outside one transaction, and IDs can be reused
  after a deletion. For saved views or links, use an ID of your own, such as a
  `uuid` property.

`LIMIT 50` needs a decision as well. For a node with 400 neighbors, asking again
brings the same best-connected neighbors, and its badge never reaches zero. The
example accepts that. A real application needs paging or a filter by
relationship type.

## Find a path in what you have

"How are these two connected?" is a shortest-path search. The cover shows one: a
paper about wild bees leads to a dataset of night air measurements in three
steps, through an author the two topics have in common.

The example runs this search in the browser, over the nodes that are visible. It
ignores the direction of relationships and gives each the same weight. That is
fast and needs no server, but the answer means "the shortest path in what you
have loaded". The database may hold a shorter one. When there is none, the
example says so and suggests loading more neighbors. If you need the true
shortest path, ask the database and merge the result like any other response.

Also look at what the path runs through. Two papers that share the topic "Urban
climate" are two steps apart, and so are most others about it. A path through a
very common node is short and says little.

## What the example contains

The example in the repository has no Neo4j driver and connects to no database. A
sample source answers the three questions from memory, using objects shaped like
the driver's. You replace that source with calls to your own server.

We ran the query above against Neo4j 5.26 with the sample data loaded, for three
different nodes. It returned the same neighbors and counts as the sample source.
We have not tested the example with a large production graph.

You can [open the example](/react/knowledge-graph/index.html), right-click a node
and follow a question of your own. The guide to
[reconciling data by ID](/docs/concepts/data-reconciliation.html) covers the
merge rules in detail.

_Drafted with AI assistance. The code samples and numbers were run before publishing._
