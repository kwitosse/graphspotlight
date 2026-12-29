---
title: Explore a Graph Step by Step in React
description: Load neighbors when someone clicks a node, undo a step, save and restore the graph, and download it as PNG and CSV.
---

# Explore a graph step by step

Start with one node, load its neighbors on click, go back a step, save the graph
and download it. This page builds the whole component in React.
<a href="../../storybook/?path=/story/explore-step-by-step--explore" target="_self">Try
it in Storybook</a>.

To only open and close the neighbors of a node, you need no code of your own:
[`GraphExpand`](./explore.md#open-neighbors) does it.

```bash
npm install @graphspotlight/react @graphspotlight/core @graphspotlight/adapter-csv
```

## 1. Load neighbors

Write a function that returns the edges of one node and the nodes at their ends.
Yours calls your API. This one has a few train lines in the page:

```ts
// cities.ts
import type { RawGraph } from '@graphspotlight/core'

export interface City {
  country: string
}

const countries: Record<string, string> = {
  Germany: 'Berlin, Hamburg, Leipzig, Munich, Frankfurt',
  Austria: 'Vienna, Salzburg',
  Czechia: 'Prague, Brno',
  Switzerland: 'Zurich, Basel'
}
const lines = [
  ['Berlin', 'Hamburg'],
  ['Berlin', 'Leipzig'],
  ['Berlin', 'Prague'],
  ['Hamburg', 'Frankfurt'],
  ['Leipzig', 'Frankfurt'],
  ['Leipzig', 'Munich'],
  ['Prague', 'Brno'],
  ['Brno', 'Vienna'],
  ['Munich', 'Salzburg'],
  ['Munich', 'Zurich'],
  ['Salzburg', 'Vienna'],
  ['Frankfurt', 'Basel'],
  ['Basel', 'Zurich']
]

/** Stands in for your API: the lines of a city and the cities at their ends. */
export async function loadNeighbors(id: string): Promise<RawGraph<City>> {
  const found = lines.filter((line) => line.includes(id))
  return {
    nodes: [...new Set(found.flat())].map(city),
    edges: found.map(([source, target]) => ({
      id: `${source}-${target}`,
      source: source!,
      target: target!,
      directed: false
    }))
  }
}

const city = (name: string) => ({
  id: name,
  label: name,
  data: {
    country:
      Object.keys(countries).find((key) => countries[key]!.includes(name)) ?? ''
  }
})
export const start: RawGraph<City> = { nodes: [city('Berlin')], edges: [] }
```

Give nodes and edges stable IDs, because the next step uses them to find out what
is new. For a Neo4j database, see [show a Neo4j graph](./neo4j.md).

## 2. Keep every step

Each step is a whole graph. Unchanged nodes are shared, so a step is small, and
undo is only a step back in the list:

```ts
// useSteps.ts
import type { RawGraph } from '@graphspotlight/core'
import { useState } from 'react'

/** Adds what is new, by ID. Returns the same graph when nothing is. */
function merge<Data>(
  graph: RawGraph<Data>,
  more: RawGraph<Data>
): RawGraph<Data> {
  const edges = graph.edges ?? []
  const nodeIds = new Set(graph.nodes.map(({ id }) => id))
  const edgeIds = new Set(edges.map(({ id }) => id))
  const newNodes = more.nodes.filter(({ id }) => !nodeIds.has(id))
  const newEdges = (more.edges ?? []).filter(({ id }) => !edgeIds.has(id))
  if (newNodes.length + newEdges.length === 0) return graph
  return {
    nodes: [...graph.nodes, ...newNodes],
    edges: [...edges, ...newEdges]
  }
}

/** Every step is a whole graph. Undo goes back to the one before. */
export function useSteps<Data>(start: RawGraph<Data>) {
  const [steps, setSteps] = useState([start])
  const graph = steps.at(-1)!
  return {
    graph,
    canUndo: steps.length > 1,
    add: (more: RawGraph<Data>) =>
      setSteps((steps) => {
        const next = merge(steps.at(-1)!, more)
        return next === steps.at(-1) ? steps : [...steps, next]
      }),
    undo: () =>
      setSteps((steps) => (steps.length > 1 ? steps.slice(0, -1) : steps)),
    reset: (graph: RawGraph<Data>) => setSteps([graph])
  }
}
```

Undo removes what the last step added. Nodes that you moved stay where they are.

## 3. Save and restore

The engine knows where each node is, so save its graph instead of your own:

```ts
// saved.ts
import { snapshotToRawGraph, type RawGraph } from '@graphspotlight/core'
import type { GraphRef } from '@graphspotlight/react'

export interface Saved<Data> {
  graph: RawGraph<Data>
  camera: { zoom: number; center: { x: number; y: number } }
}
const key = 'my-exploration'

export function save<Data>(view: GraphRef<Data> | null) {
  const engine = view?.getEngine()
  if (!engine) return
  const { zoom, center } = engine.getViewport()
  const saved: Saved<Data> = {
    // The graph of the engine also knows where each node is.
    graph: snapshotToRawGraph(engine.snapshot()),
    camera: { zoom, center }
  }
  localStorage.setItem(key, JSON.stringify(saved))
}

export function readSaved<Data>(): Saved<Data> | null {
  return JSON.parse(localStorage.getItem(key) ?? 'null')
}
```

This saves data, positions and the camera. `data` must fit into JSON. To save the
selection, closed groups or filters too, add
[`captureSavedView`](../concepts/saved-views.md).

## 4. Download a picture and tables

```ts
// files.ts
import { serializeCsvGraph } from '@graphspotlight/adapter-csv'
import type { RawGraph } from '@graphspotlight/core'
import type { GraphRef } from '@graphspotlight/react'

function download(href: string, name: string) {
  const link = document.createElement('a')
  link.href = href
  link.download = name
  link.click()
}

export function downloadPicture<Data>(view: GraphRef<Data> | null) {
  const image = view?.exportImage({ scope: 'graph', scale: 'fit' })
  if (image) download(image.dataUrl, 'cities.png')
}

export async function downloadTables(graph: RawGraph) {
  const tables = serializeCsvGraph(graph, {
    nodeFields: 'all',
    spreadsheetSafe: true
  })
  if (!tables.ok) throw new Error(tables.issues[0]?.message)
  for (const name of ['nodes', 'edges'] as const) {
    download(
      'data:text/csv;charset=utf-8,' + encodeURIComponent(tables[name].text),
      `${name}.csv`
    )
    // Safari keeps only the last of several downloads that start together.
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
}
```

`nodeFields: 'all'` writes your `data` as columns. `omittedFields` in the result
names data that is not in the files. See
[export two CSV tables](./csv-import.md#export-two-csv-tables) and
[image export](../concepts/bitmap-export.md).

## 5. Put it together

```tsx
// Explorer.tsx
import { Graph, GraphControls, type GraphRef } from '@graphspotlight/react'
import { useRef, useState } from 'react'
import { loadNeighbors, start, type City } from './cities'
import { downloadPicture, downloadTables } from './files'
import { readSaved, save, type Saved } from './saved'
import { useSteps } from './useSteps'

interface Session {
  id: number
  camera?: Saved<City>['camera']
}

export function Explorer() {
  const view = useRef<GraphRef<City>>(null)
  const { graph, canUndo, add, undo, reset } = useSteps(start)
  const [session, setSession] = useState<Session>({ id: 0 })
  const [message, setMessage] = useState('Click a city to load its lines.')

  async function expand(id: string) {
    try {
      add(await loadNeighbors(id))
      setMessage('')
    } catch (error) {
      setMessage(`Could not load ${id}. ${String(error)}`)
    }
  }
  function restore() {
    const saved = readSaved<City>()
    if (!saved) return setMessage('Nothing is saved yet.')
    reset(saved.graph)
    setSession(({ id }) => ({ id: id + 1, camera: saved.camera }))
    setMessage('Restored.')
  }

  return (
    <>
      <button type="button" disabled={!canUndo} onClick={undo}>
        Undo
      </button>{' '}
      <button
        type="button"
        onClick={() => {
          save(view.current)
          setMessage('Saved.')
        }}
      >
        Save
      </button>{' '}
      <button type="button" onClick={restore}>
        Restore
      </button>{' '}
      <button type="button" onClick={() => downloadPicture(view.current)}>
        Picture
      </button>{' '}
      <button type="button" onClick={() => downloadTables(graph)}>
        Tables
      </button>
      <Graph
        // A new key starts the graph again, with the saved camera.
        key={session.id}
        defaultViewport={session.camera}
        ref={view}
        graph={graph}
        graphUpdatePolicy="preserve"
        followNewNodes
        onNodeClick={({ nodeId }) => expand(String(nodeId))}
        ariaLabel="Train lines"
        style={{ width: '100%', height: 480 }}
      >
        <GraphControls />
      </Graph>
      <p role="status">{message}</p>
    </>
  )
}
```

- `graphUpdatePolicy="preserve"` keeps nodes where they are and places new ones next
  to their neighbors.
- `followNewNodes` moves the camera when new nodes are out of view.
- `restore` starts the graph again with a new `key`. A saved graph has all positions,
  so nothing is arranged again.
- `onNodeClick` hears the mouse and touch. For the keyboard, add
  [a list next to the graph](./common-tasks.md#offer-a-list-for-keyboard-and-screen-reader-users)
  with a button for the same function.

## Next steps

- [Explain colors with a legend](../concepts/style-scales.md#show-a-legend) that also
  hides what someone does not need.
- Load at most a few hundred neighbors at once, and tell people when there are more.
- [Filter and search](../concepts/reusable-exploration.md) what is loaded.
