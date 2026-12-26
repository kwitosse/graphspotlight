# Explore a knowledge graph

A React app for data from a graph database such as Neo4j. It starts with one
paper and its neighbors. From there you can load more neighbors, search, filter,
find a path between two nodes and change the layout. Right-click a node, a
relationship or the background for more actions. Long press on a touch screen,
or press Shift+F10 on the keyboard.

A badge such as **+3** counts the relationships that are not loaded yet. A
relationship with a `utilization` from 0 to 100 is drawn as a pipe that fills up
across its width. The sliders only change the display.

Run from the repository root:

```bash
pnpm build
pnpm examples:build:react-knowledge-graph
```

## Files

| File                                             | What it does                                               |
| ------------------------------------------------ | ---------------------------------------------------------- |
| [source.ts](src/neo4j/source.ts)                 | The three questions the app asks: start, search, neighbors |
| [sampleSource.ts](src/neo4j/sampleSource.ts)     | Answers them from memory with invented data                |
| [toGraph.ts](src/neo4j/toGraph.ts)               | Turns driver rows into GraphSpotlight nodes and edges      |
| [useKnowledgeGraph.ts](src/useKnowledgeGraph.ts) | Keeps the loaded graph and fetches neighbors               |
| [visibleGraph.ts](src/visibleGraph.ts)           | Filters the graph, finds paths and rates importance        |
| [GraphView.tsx](src/GraphView.tsx)               | Draws and arranges the graph                               |

## Use your own Neo4j database

Run the queries on your server, so the password never reaches the browser. This
one returns the neighbors of a node in Neo4j 5 or newer:

```cypher
MATCH (root)-[relationship]-(node)
WHERE elementId(root) = $id
WITH node, collect(DISTINCT relationship) AS relationships
RETURN node, relationships, COUNT { (node)--() } AS degree
ORDER BY degree DESC
LIMIT 50
```

Pass `{ node, relationships, degree }` for each record to `toGraph` and send its
result to the browser as JSON. It uses
[`@graphspotlight/adapter-neo4j`](../../../packages/adapter-neo4j/README.md),
which reads the results of other queries too. The
[Neo4j guide](../../../docs/guides/neo4j.md) starts with a smaller app.
