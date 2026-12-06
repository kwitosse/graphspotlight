# Import two selected workbook sheets

## Decision

Keep the existing [CSV/TSV import](../../docs/guides/csv-import.md) as the
supported tabular route. The TypeScript recipe in this directory demonstrates
an app-owned alternative when the host already has a bounded cell snapshot.
It maps two explicitly chosen sheets to existing graph records and validates
them with the public `createRawGraphFromRecords` API.

The synthetic fixture and its CSV equivalent produce the same node IDs and
edges. The extra value of the cell snapshot is preservation of data types
and blank versus empty-text distinctions without a CSV coercion step. IDs
such as `001` and `1` already work in both routes when stored as text.

## Input contract

Supply an inert, JSON-like snapshot produced by the host and a mapping to
two distinct, exactly named sheets. The first row contains headers. Sheet
names and column names match exactly. Blank header slots may be skipped,
and duplicate names or missing mapped columns fail. IDs, including edge
IDs and endpoints, must be explicit nonempty text without surrounding
whitespace. A numeric cell that Excel merely displays with leading zeros
must be converted to an intentional text ID by the host before import.

`null`, absent slots and short rows represent blanks. Blank rows are skipped
and blank optional data fields are omitted. An explicit empty string stays
text, and zero and false keep their types. Number cells must be finite.
Date-like text and bare serial numbers keep their original types. The host
can declare a calendar date with `{ kind: 'date', iso: '2024-02-29' }`.
The recipe checks the date and retains it as tagged data. Resolving serial
numbers or times belongs to the host, including the workbook's date-system
flag. [Excel date systems](https://support.microsoft.com/en-us/excel/date-systems-in-excel)

A formula sentinel `{ kind: 'formula' }` anywhere in an imported sheet
rejects the import. The host must retain formula provenance when it builds
the snapshot. Cached results are neither read nor trusted. Hyperlink objects
and other cell objects are rejected. A plain URL or leading equals sign in a
text cell stays inert data. Extra sheets count toward the workbook shape
limits and their values are not interpreted.

The recipe admits up to 8 sheets, 4,002 total rows (including headers and blank
rows), 32 columns per row and 20,000 total cell slots. Selected cell text and
sheet names are limited to 512 UTF-16 code units. These are snapshot limits.
They do not measure compressed input, expanded content or a decoder's memory.
Use data-only records from the host. JavaScript proxies are outside this boundary.
Workbook errors point to sheets, rows and columns where applicable. Core
validation supplies duplicate-ID and missing-endpoint errors. Publish a graph
only after conversion succeeds.

## Copy and verify

Copy `converter.ts` and `fixture.ts` and install the matching public
`@graphspotlight/core` tarball. A host can call
`convertWorkbook(syntheticWorkbook, mapping)` and load the validated graph.
The packed test also uses `@graphspotlight/adapter-csv` for comparison. Run
the command below from the SDK checkout.

```sh
node scripts/check-workbook-import-consumer.mjs
```

The test compiles and runs the copy against installed tarballs in a fresh
project, and reports the emitted converter size. The fixture is original
synthetic data under the repository MIT license. The recipe adds no workbook
library or binary fixtures.

## Reopen the decision

Revisit raw XLSX intake when a pilot shows a workflow where two CSVs or an
existing host snapshot lose needed data or add significant work. Qualify one
separately packaged decoder against that workflow. Measure its installed
and shipped size, review its direct and transitive licenses, and enforce
compressed and expanded byte budgets, entry counts, cell limits and
cancellation before importing. Require isolated tests of malformed inputs
and disabled macro, external-link and formula execution paths before making
any supported raw-workbook claim.
