# @graphspotlight/adapter-diagram

Opens Mermaid flowcharts and Graphviz files (DOT) as interactive graphs. It
reads text and returns a `RawGraph`, so your visitors can search, drag, filter
and follow connections in a diagram that was only a picture before.

**Stability:** optional package outside the six core packages. The API can still
change during the public alpha.

```ts
import { parseMermaid } from '@graphspotlight/adapter-diagram'

const result = parseMermaid(`flowchart LR
  subgraph Shop
    web[Web shop] -->|orders| db[(Database)]
  end`)
if (result.ok) {
  const { graph, groups, direction } = result.document
  // Pass `graph` and `groups` to a binding or an engine and run a layout.
} else {
  // result.issues names the line and column of every mistake.
}
```

`parseDot(text)` does the same for Graphviz. Import only the function you use:
the other one stays out of your bundle. The only dependency is
`@graphspotlight/core`. Mermaid and Graphviz are not needed, and nothing is run,
fetched or drawn while reading.

## What you get

| Field             | Content                                                                          |
| ----------------- | -------------------------------------------------------------------------------- |
| `graph`           | Nodes and edges with labels, directions, shapes, colors and dash patterns        |
| `groups`          | Subgraphs and clusters, ready for the `groups` prop or `engine.setViewGroups`    |
| `direction`       | `TB`, `BT`, `LR` or `RL` for `createHierarchicalLayout`, when the text names one |
| `groupDirections` | Directions of Mermaid subgraphs with their own, for the option of the same name  |
| `title`           | The title of the diagram, when it has one                                        |
| `lines`           | The lines that mention each node and create each edge                            |

`data` holds text values: `shape`, `link`, `tooltip` and `class` when the diagram
sets them, and every DOT attribute that is not a drawing instruction, such as
`team=Web`. Links are limited to `http`, `https`, `mailto` and relative
addresses. Edge IDs are readable (`web-db`, then `web-db-2`) and stay the same
when other lines change.

## What is reported

A text with a mistake fails as a whole and never returns half a graph. Pass
`{ skipInvalidStatements: true }` to `parseMermaid` to leave out the lines with
mistakes instead, for example while someone types.

Valid parts without a counterpart in a graph do not fail. They are listed in
`issues` with `severity: 'info'`, the line and how often they occur, for example
`The shape "cyl" is drawn as pill.` See the
[diagram guide](../../docs/guides/diagram-import.md) for the full list.

Other Mermaid diagrams, such as sequence diagrams, fail with `DIAGRAM_TYPE`.
Defaults: 10,000,000 characters, 100,000 nodes, 200,000 edges and 100 issues.
Change them with `maxCharacters`, `maxNodes`, `maxEdges` and `maxIssues`.
