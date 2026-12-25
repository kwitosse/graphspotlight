---
title: 'Graph Playground: Paste CSV, JSON, Mermaid or DOT'
description: Paste text, CSV, JSON, a Mermaid flowchart or a Graphviz file and get a graph you can explore, restyle, share as a link and copy as code. No account needed.
---

# Try your data in the playground

Paste your data and get a graph you can explore, restyle, share and turn into
code. You need no account and no installation.

[Open the playground](../../playground/index.html).

## Data it reads

The playground recognizes the format while you type. **Open file** and drag and
drop work too.

| Format        | Example                              | Good for                           |
| ------------- | ------------------------------------ | ---------------------------------- |
| Text          | `Web -> Orders: calls`               | Sketching a graph by hand          |
| Table         | `from,to,type`                       | CSV files and spreadsheets         |
| JSON          | `{ "nodes": [...], "edges": [...] }` | Data from an app or an API         |
| Mermaid       | `flowchart LR`                       | Diagrams from your Markdown        |
| Graphviz      | `digraph { a -> b }`                 | DOT files from other tools         |
| GraphML, GEXF | `<graphml>`, `<gexf>`                | Files from Gephi, yEd and NetworkX |

**Text.** Write one connection per line. `A -> B` has a direction, `A -- B` has
none, and `A -> B -> C` is a chain. Text after a colon is the label. A line
without an arrow describes a node: `Orders: Order service, team=Shop, load=3`.
Lines that start with `#` are comments. Two names per line, separated by a
space, work as well.

**Table.** Columns named `source` and `target` or `from` and `to` become the
connections. Otherwise the first two columns are used, and you can choose others
below the text. Add a table of nodes after a blank line, or open both files at
once. A table with an `id` and a `manager` or `parent` column becomes a tree.

**JSON.** Besides GraphSpotlight data, it reads the shapes used by D3, React
Flow, Cytoscape, vis-network and Graphology, lists of connections, and nested
`children`. Positions and styles from other libraries are not taken over.

**Mermaid and Graphviz.** Nodes, edges, labels, groups, shapes and colors are
read. You can paste a Markdown text with a Mermaid flowchart in it: the first one
is drawn. Parts that look different here are listed below the text. The
[diagram guide](./diagram-import.md) says what is read. Other Mermaid diagrams,
such as sequence diagrams, are not.

**GraphML and GEXF.** Labels, data, colors and shapes are read. The playground
arranges the nodes itself, so positions and sizes from the file are not used.

The playground draws up to 2,000 nodes and 6,000 edges and reads up to one
million characters. These limits belong to the playground, not to the library.

## Find a line in the graph

Click a node or an edge to mark its line in the text. Put the cursor in a line to
mark its item in the graph. This works for text, tables, Mermaid and
Graphviz.

## Find groups and key nodes

Under **Look**, set **Color by** to **Groups found in the graph** to see which
nodes belong together. Each group is named after its best connected node. Set
**Size by** to **Shortest routes through it** to find the nodes that link others.
The results also appear in the details of a node and in the copied code. Read
[how the analysis works](./analytics.md#show-groups-and-key-nodes).

## Take the code with you

**Code** shows a complete component for React or Vue, or a TypeScript module, with
the same data, layout and colors. Graphs with more than 120 nodes and edges read
their data from `graph.json`, which you can download there.

Nodes that you dragged start at their arranged place in the code. The code uses
the colors of the light or dark mode that is active.

## Share a link

**Share** creates a link that contains the whole text field, comments included,
and your choices under **Look**. Anyone with the link can read that data.

The data is stored after the `#` in the address. Browsers do not send this part
to the server, so nothing is uploaded when you create or open a link. Your
browser history and the app you send the link with can still keep it. Do not
share a link to data that the recipient must not see.

## Where your data stays

Text and files are read in your browser. A draft survives a reload and is removed
when you close the tab.

To validate files, report every problem and keep typed IDs in your own app, use
the [import guide](./csv-import.md).
