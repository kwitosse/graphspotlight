# @graphspotlight/adapter-csv

Optional CSV/TSV parsing, explicit table-to-graph mapping and two-table export.
Only the public `@graphspotlight/core` package is required; no browser, engine or
spreadsheet runtime is imported.

**Stability:** optional package outside the six core packages. The API can still
change during the public alpha.

```ts
import { parseCsvGraph } from '@graphspotlight/adapter-csv'

const result = parseCsvGraph({
  nodes: {
    text: 'service,title\n001,API\n002,Worker',
    columns: { id: 'service', label: 'title' }
  },
  edges: {
    text: 'from,to\n001,002',
    columns: { source: 'from', target: 'to' }
  }
})
if (result.ok) {
  // Pass result.graph to an engine/store, or transform the RawGraph first.
} else {
  // result.issues contains table, physical record line and column when known.
}
```

`parseCsvTable(text, options?)` exposes frozen columns and rows for mapping
previews. `parseCsvGraph(input, options?)` validates both tables and the complete
graph before returning a `RawGraph`. Failures never contain a partial graph or
table. The adapter itself never mutates an existing graph.

Values remain strings, including leading zeros and whitespace. Column names
are exact and case-sensitive. All original cells are retained in frozen `data`
records. The returned `RawGraph` follows the existing mutable interchange
contract; validate it again on publication if you transform it.

Use `{ delimiter: '\t' }` for TSV. Quoted delimiters/newlines, doubled quotes,
CRLF/LF/CR and an initial BOM are supported. Physically empty records are
skipped, as is an Excel `sep=` first line that names the delimiter in use.
`parseCsvGraph` also ignores rows at the end that hold separators only.
Duplicate/empty headers, wrong row widths and malformed quoting fail.
Node IDs and edge endpoints must be nonblank. An optional `directed` edge column
accepts `true`/`false`, `yes`/`no`, `1`/`0` or `directed`/`undirected` (trimmed,
any case); blank cells keep core's directed default and other values fail with
`INVALID_EDGE` on `field: 'directed'`. Optional blank edge IDs use core's
existing generated-ID policy. Core errors retain their codes; errors that cannot
be attributed to a single row do not invent one.

Per-table defaults: 10,000,000 UTF-16 code units (`maxCharacters`), 100,000 data
rows (`maxRows`), 256 columns (`maxColumns`), 100 diagnostics (`maxIssues`).
`issuesTruncated` reports known omitted diagnostics. Parsing is synchronous and
bounded; applications choose smaller budgets for interactive input.

This package accepts delimited text, including spreadsheet CSV exports. Native
XLSX workbooks, file fetching, streaming, automatic type inference and graph
reconciliation are separate concerns.

`serializeCsvGraph(graph, options?)` returns `nodes` and `edges` tables with
their import mappings. A successful result can be passed directly to
`parseCsvGraph`. Use the same delimiter for both calls if you override comma.
Choose the graph to pass in your app, for example the source or a visible view
whose edges only connect included nodes. See the [CSV export guide](../../docs/guides/csv-import.md#export-two-csv-tables)
for the columns, identity rules and opt-in spreadsheet mode.
`nodeFields` and `edgeFields` add fields of your `data` as columns, as a list or
`'all'`. `omittedFields` in the result names the data that is in no column.

See the [import example](../../examples/vanilla/csv-import/src/main.ts).
