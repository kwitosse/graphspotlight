# Bring your own data

[Open the own-data playground](../../vanilla/csv-import/index.html).

Choose a format and paste text, choose a file using the keyboard, or drop one
file per input. JSON uses a single object with `nodes` and optional `edges`
arrays. CSV and TSV use a node table and an optional edge table. Semicolon
exports remain supported. **Load example input** fills a starter for the
selected format.

1. **Read columns** shows up to five rows and twelve fields per table. The
   chosen mapping fields come first. A file selection starts preview
   automatically.
2. Select a node ID and, for edges, source and target fields. Labels and the edge
   ID are optional. The names are exact, including case and spaces. CSV/TSV IDs
   stay strings, so `001` and `1` differ. JSON retains string and numeric IDs.
   For JSON, `1` and `"1"` collide because their normalized core keys match.
3. **Import graph** applies the graph after validation and layout. Diagnostics
   reference the source, JSON record, or physical CSV/TSV line and column when
   available. A quoted value can span multiple lines in a table.

An invalid or cancelled operation keeps the last graph and its recipe. **Retry**
repeats the last operation with the current values. **Reset** returns to the
public starter and clears the draft, selected files and presentation choices.
The playground processes inputs in a browser worker that can be terminated.
Limits per input are 256 KiB/file or 262,144 UTF-16 code units, 1,000 nodes,
3,000 edges and 64 fields per table. Each job has 10 seconds and displays at most
12 diagnostic lines.

## Run a recipe

Choose a layout, palette, node size and label visibility, then select Vanilla or
React under **Run this graph in your own app**. **Copy recipe** copies the module.
**Download configuration** saves the applied version 1 presentation as JSON.
**Download graph** explicitly saves the current normalized graph locally, including
its data. The recipe carries the chosen layout, palette, size, and label
visibility into your app. The playground's **Appearance** also changes its
graph background and contrast colors. Your app can set its own theme. The
recipe reads its graph from the local file chooser.

In a local browser project with a bundler such as Vite, make the built
`@graphora/core` and `@graphora/layouts` packages available as dependencies.
For Vanilla also use `@graphora/engine` and `@graphora/renderer`. For React add
`@graphora/react`, `react` and `react-dom`. Use packages from the same build.
Put the copied module in `recipe.js` alongside this `index.html`.

```html
<!doctype html>
<html lang="en">
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Graphora recipe</title>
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

The playground keeps files and text in the browser session. The recipe and
presentation download contain only the applied preset values. Source file names,
raw data and mapping fields stay out of URLs. The recipe runs as a regular local
module with public dependencies.

## Use the adapters directly

The optional `@graphora/adapter-csv` package turns delimited text into validated
Graphora input. Use explicit mappings to connect business columns to node IDs,
labels and edge endpoints.

```ts
import { parseCsvGraph } from '@graphora/adapter-csv'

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
Headers must be unique and nonblank. Table input cells remain as strings in each
item's `data`. Blank optional edge IDs receive normal core-generated IDs.
The adapter runs synchronously and exposes `maxCharacters`, `maxRows`,
`maxColumns` and `maxIssues` options. Workbook, coercion and fetching concerns
belong to the consumer. [Generated adapter API](../api/reference/modules/_graphora_adapter-csv.html).
