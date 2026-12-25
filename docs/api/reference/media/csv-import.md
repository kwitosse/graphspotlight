---
title: Turn CSV, TSV or JSON Into a Network Graph
description: Paste or upload CSV, TSV or JSON, map columns to nodes and edges and fix reported errors. Then use the same adapters in your code.
---

# Import CSV, TSV or JSON

This browser example turns pasted or uploaded JSON, CSV or TSV into a graph
by letting you map columns to nodes and edges. Use it to try your own data
before writing import code.

[Open the import example](../../vanilla/csv-import/index.html). To paste data and get a
styled graph right away, use the [playground](./playground.md) instead.

Choose a format and paste text, choose a file using the keyboard, or drop one
file per input. JSON uses a single object with `nodes` and optional `edges`
arrays. CSV and TSV use a node table and an optional edge table. Semicolon
exports remain supported. **Load example input** fills a starter for the
selected format.

1. **Read columns** shows up to five rows and twelve fields per table. The
   chosen mapping fields come first. A file selection starts preview
   automatically.
2. Select a node ID and, for edges, source and target fields. Labels, the edge
   ID and the edge direction are optional. The names are exact, including case and spaces. CSV/TSV IDs
   stay strings, so `001` and `1` differ. JSON retains string and numeric IDs.
   For JSON, `1` and `"1"` collide because their normalized core keys match.
3. **Import graph** applies the graph after validation and layout. Diagnostics
   reference the source, JSON record, or physical CSV/TSV line and column when
   available. A quoted value can span multiple lines in a table.

An invalid or cancelled operation keeps the last graph and its recipe. **Retry**
repeats the last operation with the current values. **Reset** returns to the
public starter and clears the draft, selected files and presentation choices.
The example processes inputs in a browser worker that can be terminated.
Limits per input are 256 KiB/file or 262,144 UTF-16 code units, 1,000 nodes,
3,000 edges and 64 fields per table. Each job has 10 seconds and displays at most
12 diagnostic lines.

## Run a recipe

Choose a layout, palette, node size and label visibility, then select Vanilla or
React under **Run this graph in your own app**. **Copy recipe** copies the module.
**Download configuration** saves the applied version 1 presentation as JSON.
**Download graph** explicitly saves the current normalized graph locally, including
its data. The recipe carries the chosen layout, palette, size, and label
visibility into your app. The example's **Appearance** also changes its
graph background and contrast colors. Your app can set its own theme. The
recipe reads its graph from the local file chooser.

In a local browser project with a bundler such as Vite, make the built
`@graphspotlight/core` and `@graphspotlight/layouts` packages available as dependencies.
For Vanilla also use `@graphspotlight/engine` and `@graphspotlight/renderer`. For React add
`@graphspotlight/react`, `react` and `react-dom`. Use packages from the same build.
Put the copied module in `recipe.js` alongside this `index.html`.

```html
<!doctype html>
<html lang="en">
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>GraphSpotlight recipe</title>
  <label for="recipe-input">Graph file</label>
  <input type="file" id="recipe-input" accept=".json" />
  <output id="recipe-status" role="status"></output>
  <div id="graph" style="width: 100%; height: 400px"></div>
  <script type="module" src="./recipe.js"></script>
</html>
```

Serve the project locally and open the downloaded `graph.json` with that chooser.
Both recipes call `parseRawGraphJson` and the public Circle or Grid factory. The
Vanilla module mounts `createGraphEngine` with `CanvasGraphRenderer`. The React
module renders `Graph`. They reproduce the presentation and graph topology. The
camera fits the graph to the dimensions of the new container.

The example keeps files and text in the browser session. The recipe and
presentation download contain only the applied preset values. Source file names,
raw data and mapping fields stay out of URLs. The recipe runs as a regular local
module with public dependencies.

## Use the adapters directly

The optional `@graphspotlight/adapter-csv` package turns delimited text into validated
GraphSpotlight input. Use explicit mappings to connect business columns to node IDs,
labels and edge endpoints.

```ts
import { parseCsvGraph } from '@graphspotlight/adapter-csv'

const result = parseCsvGraph({
  nodes: {
    text: 'service,name\n001,API\n002,Worker',
    columns: { id: 'service', label: 'name' }
  },
  edges: {
    text: 'from,to\n001,002',
    columns: { source: 'from', target: 'to' }
  }
})

if (result.ok) {
  engine.loadGraph(result.graph)
  await engine.runLayout({ fitToView: { padding: 56 } })
} else {
  // Present issues with textContent, preserving table, line and column context.
  console.log(result.issues, result.issuesTruncated)
}
```

Call `parseCsvTable(text)` for column names and rows with one-based physical
starting lines. Pass `{ delimiter: '\t' }` for TSV or `{ delimiter: ';' }` for
semicolon exports. Quoted separators, newlines and doubled quotes are supported.
An Excel file may start with a line such as `sep=;`. It is skipped when it names
the delimiter in use, otherwise the error tells you which one to pass. Rows at
the end that hold separators only are ignored. Between other rows they fail with
their line number.
Headers must be unique and nonblank. Table input cells remain as strings in each
item's `data`. Blank optional edge IDs receive normal core-generated IDs.

Map `directed` to a column when some connections have no direction:

```ts
parseCsvGraph({
  nodes: { text: 'id\na\nb', columns: { id: 'id' } },
  edges: {
    text: 'from,to,mode\na,b,undirected\nb,a,',
    columns: { source: 'from', target: 'to', directed: 'mode' }
  }
})
```

Cells are trimmed and compared without case: `true`, `yes`, `1` and `directed`
mean directed; `false`, `no`, `0` and `undirected` mean undirected. A blank cell
keeps core's default, which is directed. Any other value fails the whole import
with `INVALID_EDGE`, `field: 'directed'`, the physical line and the column. The
playground offers the same choice as **Edge direction**; for JSON it also accepts
booleans, and an unmapped direction keeps a JSON `directed` flag.
The adapter runs synchronously and exposes `maxCharacters`, `maxRows`,
`maxColumns` and `maxIssues` options. Workbook, coercion and fetching concerns
belong to the consumer. [Generated adapter API](../api/reference/modules/_graphspotlight_adapter-csv.html).

## Export two CSV tables

Choose the scope before calling `serializeCsvGraph`. Pass your source `RawGraph`
or take a snapshot of the full graph before filtering. Keep the matching nodes
and retain edges whose `sourceKey` and `targetKey` both match a retained node's
`key`. Convert the filtered snapshot with `snapshotToRawGraph` to carry its
edge IDs into the subset. This preserves the full graph's IDs when filtering
would otherwise change the order of edges with missing IDs.

```ts
import { parseCsvGraph, serializeCsvGraph } from '@graphspotlight/adapter-csv'

const options = { delimiter: ';' }
const exported = serializeCsvGraph(chosenGraph, options)
if (exported.ok) {
  // Save exported.nodes.text and exported.edges.text as separate UTF-8 files.
  const reimported = parseCsvGraph(exported, options)
  console.log(reimported)
} else {
  console.log(exported.issues)
}
```

| Table       | Columns in order                              |
| ----------- | --------------------------------------------- |
| `nodes.csv` | `id`, `label`                                 |
| `edges.csv` | `id`, `source`, `target`, `directed`, `label` |

To add fields of your `data` as columns, name them or ask for all:

```ts
const withData = serializeCsvGraph(chosenGraph, {
  nodeFields: 'all',
  edgeFields: ['since']
})
if (withData.ok) {
  // Data that is in no column, for example { nodes: [], edges: ['amount'] }
  console.log(withData.omittedFields)
}
```

A list keeps your order. A name that no record has gives an empty column. Dates
become ISO text, and lists and objects become JSON. After an import, every field is
text. A field whose name is already a column, such as `label`, is not written again.
`omittedFields` names it when its value differs from that column. A value without a
text, such as a function, returns an issue with its field.

Both files include headers even when empty. Records follow the input array order.
The default delimiter is comma and records end in CRLF. Fields containing
delimiters, quotes or line breaks are quoted, and quotes inside cells are doubled.
The returned `columns` map matches the headers. Use the same delimiter when
reimporting and raise the parser's per-table limits if needed for a large export.

String IDs and endpoint text, including leading zeros and surrounding whitespace,
survive reimport. Numeric IDs use core's string key, so number `1` reimports as
string `"1"`. Missing edge IDs become core-generated IDs based on the supplied
graph's edge order. Empty or whitespace-only IDs and invalid graphs return
diagnostics without tables. Source and target order stays intact, including on
undirected edges. Direction is written as `true` or `false`, with `true` for
the core default. Missing labels and empty labels both produce empty cells and
reimport as empty strings. Positions and attributes are not exported.

In the default export, a generated edge ID survives reimport byte for byte.
The CSV carries the ID as an explicit cell, so the reimported snapshot has
`generatedId: false` for that edge. `compareGraphSnapshots` requires explicit
edge IDs on both snapshots and rejects the original snapshot with generated
IDs. To compare using the assigned IDs, create a new snapshot from
`snapshotToRawGraph(originalSnapshot)` before comparing.

Use `{ spreadsheetSafe: true }` for spreadsheet delivery. It prefixes an
apostrophe to cells that begin with tab, CR or LF, or with `=`, `+`, `-` or `@`
after optional whitespace, including full-width variants. This deliberately
changes the exported text and can affect identifiers. Values that are
numbers in your data stay as they are. Leave the option off for machine reimport. If the transformed IDs collide within either table,
export returns `DUPLICATE_NODE_ID` or `DUPLICATE_EDGE_ID` without either table.
Quoting protects the table structure in either mode.

Try the <a href="../../storybook/?path=/story/csv-export--export-tables" target="_self">Storybook export</a>
or run `node scripts/check-csv-export-consumer.mjs` from an installed checkout
to exercise the same recipe against isolated local tarballs.

## Map a JSON API response

A REST or database API needs no adapter package. Keep fetching, authentication,
retries and caching in your app, check each decoded page, then let core validate
the complete graph once. A bad page or a link to a missing node yields an error
and no partial graph, just like the CSV adapter.

```ts
import { createRawGraphFromRecords } from '@graphspotlight/core'

// Example response: { services: [{ id, name }], links: [{ id, from, to, kind }], next }
const response = await fetch('/api/catalog', {
  headers: { authorization: `Bearer ${token}` },
  signal
})
if (!response.ok) throw new Error(`HTTP ${response.status}`)
const page = mapPage(await response.json()) // your shape checks

const graph = createRawGraphFromRecords({
  nodes: page.services,
  node: { id: (s) => s.id, label: (s) => s.name, data: (s) => s },
  edges: page.links,
  edge: {
    id: (l) => l.id,
    source: (l) => l.from,
    target: (l) => l.to,
    directed: (l) => l.kind !== 'peer',
    data: (l) => l
  }
})
engine.loadGraph(graph)
```

The complete recipe in
`docs/recipes/json-api-graph.ts`
adds field checks with page and record positions, follows `next` links until
the last page, and stops at a page limit, a repeated URL or a record budget. Its
test, `tests/json-api-recipe.test.ts`, uses a fake `fetch`, so you can replace
the source without an account. `createRawGraphFromRecords` throws `GraphError`
with core codes such as `MISSING_EDGE_TARGET` when the records do not form a
valid graph.
