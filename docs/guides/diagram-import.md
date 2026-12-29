---
title: Open Mermaid and Graphviz Files as Interactive Graphs
description: Turn a Mermaid flowchart or a Graphviz DOT file into a graph you can search, drag and filter, in TypeScript or in the browser without code.
---

# Open Mermaid and Graphviz diagrams

A Mermaid or Graphviz drawing is a picture. Open the same text as a graph, and
people can drag nodes, search, follow connections and close groups.

To try it without code, paste your text into the
[playground](../../playground/index.html). It also finds a Mermaid flowchart
inside a Markdown file.

## Read the text

```sh
npm install @graphspotlight/react @graphspotlight/adapter-diagram
```

```tsx
import { parseMermaid } from '@graphspotlight/adapter-diagram'
import { Graph } from '@graphspotlight/react'

const result = parseMermaid(`flowchart LR
  subgraph shop [Shop]
    web[Web shop] -->|orders| db[(Database)]
  end
  db --> report{Report ready?}`)

export function Diagram() {
  if (!result.ok) return <p>{result.issues[0].message}</p>
  const { graph, groups } = result.document
  return <Graph graph={graph} groups={groups} style={{ height: 400 }} />
}
```

For Graphviz, call `parseDot(text)`. The result has the same form. Parse outside
the component or in `useMemo`, so that a render does not load the graph again.

The reader is a separate package with no dependency besides
`@graphspotlight/core`. It does not run Mermaid or Graphviz, and the other
packages do not get larger. To keep it out of the first load, import it when
someone opens a file:

```ts
const { parseDot } = await import('@graphspotlight/adapter-diagram')
```

To arrange the graph in layers like the original, pass the direction of the
diagram to the layout:

```ts
import { createHierarchicalLayout } from '@graphspotlight/layouts'

const diagram = result.ok ? result.document : undefined
const layout = createHierarchicalLayout({
  direction: diagram?.direction ?? 'TB',
  // Mermaid subgraphs can have a `direction` of their own.
  groupDirections: diagram?.groupDirections
})
```

The hierarchical layout and the automatic one keep the boxes of groups apart.
[Other layouts](../concepts/nested-groups.md#layouts-and-open-groups) need a
wrapper for that.

## What is read

| In the diagram            | Mermaid                                   | Graphviz                                      |
| ------------------------- | ----------------------------------------- | --------------------------------------------- |
| Nodes, labels, directions | Yes                                       | Yes, also HTML and record labels              |
| Edges and their labels    | All link types, chains and `&`            | Chains, node lists, subgraphs as ends         |
| Groups                    | `subgraph`, nested                        | Clusters, nested                              |
| Edges to groups           | Links to a subgraph                       | `lhead` and `ltail` with `compound=true`      |
| Shapes                    | Bracket and `@{ shape: … }` forms         | `shape`, `style=rounded`                      |
| Colors and lines          | `style`, `classDef`, `class`, `linkStyle` | `color`, `fillcolor`, `style`, `penwidth`     |
| Arrowheads                | Arrow, circle, cross                      | `dir`, `arrowhead`, `arrowtail`, also hollow  |
| Links and tooltips        | `click` with an address                   | `URL`, `href`, `tooltip`                      |
| Positions                 | Mermaid text has none                     | `pos`, for example from `dot -Tdot`           |
| Your own values           | `class`                                   | Every attribute Graphviz does not use to draw |

Your own values, `shape`, `link`, `tooltip` and `class` are text in the `data` of
a node or edge. Only `http`, `https`, `mailto` and relative addresses become a
`link`, because a diagram can come from anyone.

If all nodes of a DOT file have a position, pass `layout={null}` to keep them.

## What looks different

Some parts are valid but have no counterpart in a graph. The diagram still opens,
and `result.issues` names each of these parts with its first line and how often
it occurs:

- Shapes without an equivalent become the closest one. A database cylinder is
  drawn as a pill.
- Fonts, text colors, gradients, images, themes and settings are not applied.
- Hints that only move nodes, such as `rank=same` or invisible links, are left out.
- A link between a Mermaid subgraph and its own content gets a node with the name
  of the subgraph inside it.
- Functions behind a Mermaid `click` are never called.

```ts
for (const { message, line, count = 1 } of result.issues)
  console.info(`Line ${line ?? '?'}: ${message} (${count})`)
```

## What is refused

A text with a mistake gives `ok: false` with the line and column, and never half a
graph. To leave out only the lines with mistakes, for example while someone
types, call `parseMermaid(text, { skipInvalidStatements: true })`.

Other Mermaid diagrams, such as sequence, class or state diagrams, are refused
with the code `DIAGRAM_TYPE`. Of a DOT file with several graphs, the first is
read.

Texts over 10,000,000 characters, 100,000 nodes or 200,000 edges are refused.
Change the limits with `maxCharacters`, `maxNodes` and `maxEdges`.
Subgraphs can be nested 200 levels deep. A short text whose lists and defaults stand
for an extreme amount of content is refused as well. All of these give the code
`DIAGRAM_LIMIT`.

GraphSpotlight does not write Mermaid or DOT files. To exchange data in both
directions, use [CSV](./csv-import.md), [GraphML](./graphml-exchange.md) or
[GEXF](./gexf-exchange.md).
