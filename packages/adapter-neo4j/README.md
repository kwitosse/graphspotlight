# @graphspotlight/adapter-neo4j

Turns the result of a Cypher query into nodes and edges for GraphSpotlight. It
has no dependency on `neo4j-driver` and runs in Node.js and in browsers.

**Stability:** optional package outside the six core packages. The API can still
change during the public alpha.

```ts
import { neo4jToGraph } from '@graphspotlight/adapter-neo4j'

const result = await driver.executeQuery(
  'MATCH (n)-[r]->(m) RETURN n, r, m LIMIT 100'
)
const { graph, issues } = neo4jToGraph(result)
```

Pass `graph` to the `graph` prop or to `engine.loadGraph`.

## What it reads

- `result` or `result.records` of `neo4j-driver` 4.4 and newer
- Records sent as JSON, for example
  `result.records.map((record) => record.toObject())`
- The JSON body of the Neo4j Query API, plain or typed
- Plain rows such as `[{ n, r, m }]`

It finds nodes, relationships and paths in every column, also inside lists and
maps, and keeps one copy of each.

## What you get

| Neo4j                                      | Graph                                        |
| ------------------------------------------ | -------------------------------------------- |
| `elementId`                                | `id`, the same in every query                |
| Labels and properties of a node            | `data.labels` and `data.properties`          |
| Type and properties of a relationship      | `label`, `data.type` and `data.properties`   |
| Property `name` or `title`, then the label | `label` of the node                          |
| Integer                                    | Number, or text when a number would round it |
| Date, time and duration                    | ISO 8601 text                                |
| Point                                      | `{ srid, x, y }`, with `z` in space          |
| Vector and byte array                      | List of numbers                              |

Plain JSON of the Query API contains points as text, so they stay text.
`neo4jValue(value)` converts one value the same way, for example a `count(*)`.

## Options

- `addTo: graph` merges the result into a copy of an earlier graph. Known nodes
  keep their positions.
- `missingNodes` decides about relationships whose nodes are in neither the result
  nor `addTo`. `'placeholder'`, the default, adds a node with the label
  "Not loaded" and `data.placeholder: true`. `'skip'` leaves the relationship out.
  `'keep'` keeps it for a store that has the nodes, for example with
  `createNeighborLoader`.
- `nodeLabel(node)` and `relationshipLabel(relationship)` return your own texts.

`issues` lists every missing node with the relationships that need it. It also
says when there are rows without any node or relationship, as after
`RETURN n.name`. A failed Query API response and input that is not a query result
throw.

The guide [Show a Neo4j graph in React](../../docs/guides/neo4j.md) builds an app
that loads more neighbors on a click.
