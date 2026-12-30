---
title: Open a Large graphify graph.json in the Browser
description: Open the graph.json that graphify writes and explore thousands of functions, files and links by folder. The file stays in your browser. With React code.
---

# Open a graphify code graph

graphify reads a code base and writes its functions, files and links to
`graph.json`. This React example opens that file and lets you explore all of it,
also with tens of thousands of nodes.

[Open the viewer](../../react/graphify-viewer/index.html) or
[view its source](../../source/examples/react/graphify-viewer/src/graph-view.tsx.html).

It starts with a graph of our own core package.

## Use your own project

1. Run `graphify update .` in your project, or use a graph you already have.
2. Choose **Open graph.json** and pick `graph.json` from the `graphify-out` folder.
   You can also drop the file on the page.

The file stays in your browser. The page sends no requests with its content.

## Things to try

- Click a group to open it. The largest ones are open at the start, until about
  twelve groups show.
- Search for a function. The groups around it open, and a panel shows its file, its
  line and what it is connected to.
- Switch between **Folders** and **Linked code**. The second one groups code that
  uses each other, wherever it is stored.
- Open **Filter** to keep only some relations, such as calls or imports.

## What it shows

| In `graph.json`               | In the graph                                         |
| ----------------------------- | ---------------------------------------------------- |
| `nodes`                       | One node each, inside its folder and file            |
| `links` or `edges`            | One edge each. A dashed edge was inferred, not read. |
| Nodes without a `source_file` | Hidden at first. Turn them on under **Filter**.      |
| Edges to a missing node       | Left out. The line at the bottom says how many.      |

The viewer makes its own groups and does not use the communities that graphify
stores in the file.

## How it works

| File                                                                                    | What it does                                      |
| --------------------------------------------------------------------------------------- | ------------------------------------------------- |
| [`read-graph.ts`](../../source/examples/react/graphify-viewer/src/read-graph.ts)        | Checks the file and turns it into nodes and edges |
| [`folders.ts`](../../source/examples/react/graphify-viewer/src/folders.ts)              | Finds the folder levels that say something        |
| [`open-large.ts`](../../source/examples/react/graphify-viewer/src/open-large.ts)        | Decides which groups are open at the start        |
| [`app.tsx`](../../source/examples/react/graphify-viewer/src/app.tsx)                    | Opens files and builds the groups in short steps  |
| [`graph-view.tsx`](../../source/examples/react/graphify-viewer/src/graph-view.tsx.html) | Connects the data to the `Graph` component        |

The groups come from `createOverviewGroupsInSlices`, which lets the page react while
it works. [Large graphs](./large-graphs.md) explains it for your own data.

Checked with files from graphify 0.9.138 in Chromium, up to 22,710 nodes and 53,920
edges. This example is not affiliated with Graphify Labs.
