---
title: Import and Export GraphML in TypeScript
description: Read and write a flat GraphML graph with typed data in TypeScript. Covers coordinates, card sizes, groups, ports and what is rejected.
---

# Exchange a GraphML service graph

The optional `@graphspotlight/adapter-graphml` package reads and writes one flat
GraphML graph with typed scalar data. Your application publishes only a
successful result; invalid input leaves the current graph and Canvas intact.

[Try service graph exchange](../../vanilla/graphml/index.html).

```ts
import { parseGraphMl, serializeGraphMl } from '@graphspotlight/adapter-graphml'
const result = parseGraphMl(xml)
if (result.ok) {
  engine.loadGraph(result.document.graph)
  await engine.runLayout({ fitToView: true })
  const output = serializeGraphMl(result.document)
  if (output.ok) saveText(output.xml)
} else {
  showIssues(result.issues, result.issuesTruncated)
}
```

`GraphMlDocument` contains ordinary `RawGraph<GraphMlValues, GraphMlValues>`,
`keys`, `edgeDefault`, optional `graphId` and `graphData`. You can also construct
one for export. Data records use schema key IDs; names are descriptive and may
repeat. Missing data inherits applicable defaults. No opaque business objects,
JSON blobs, dates or formulas are inferred.

Roundtrip preserves textual IDs, topology, directions, key types/domains,
defaults and effective scalar values. Mixed directed/undirected edges, parallel
edges and self-loops preserve separate IDs. A node and edge may both be `001`:
their ID namespaces are independent. Leading zeroes and legal Unicode stay
strings. IDs with spaces or symbols import and export unchanged with a notice,
because the GraphML schema only allows name tokens (NMTOKEN). Empty IDs reject.
Numeric Core IDs export as canonical text with a normalization count; import
always returns strings.

`string` preserves decoded whitespace and Unicode; booleans accept
`true`/`false`/`1`/`0` and Python's `True`/`False`; `int` is signed32; `long` is an exact signed64 canonical
decimal **string**, with type retained in the schema. `float` returns a finite
binary32 Number and `double` a finite Number, including signed zero. `NaN` and
infinity are left out of `data` with a notice, or fail when the key has a
default. Out-of-range integers and type mismatches fail. Numeric spelling can
canonicalize and defaults may export explicitly. XML bytes/comments and
explicit-versus-inherited spelling are not roundtrip properties.

No declared key automatically becomes a label, position or renderer style. Only
[yEd graphics](#files-from-networkx-igraph-and-yed) do. Export
rejects defined Core labels, non-null positions and nonempty attributes instead
of silently losing them. Express exchange fields as declared scalar data. The
example keeps its original document separate from display labels/circle layout
positions and exports the document, not the decorated engine snapshot.

### Files from NetworkX, igraph and yEd

These files import without an option. A successful result lists everything that
was skipped or changed in `issues`, each with `severity: 'info'`. One entry
stands for all places of the same kind: it names the first item and the count.
Show them to the person who chose the file:

```ts
const result = parseGraphMl(xml)
if (result.ok) {
  engine.loadGraph(result.document.graph)
  for (const { message, itemId, keyId } of result.issues)
    console.info(message, itemId, keyId)
}
```

| In the file                                         | Result                                                                                                                                                           |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Edge without an ID (igraph, NetworkX)               | Gets `graphml:edge:N`. The same file always gives the same IDs, and they never repeat an ID in the file. `report.generatedEdgeIds` lists each with its position. |
| Edge ID used twice (NetworkX multigraphs)           | The first edge keeps it. Later ones get a generated ID, and `originalId` in the report keeps the text from the file.                                             |
| Key without `attr.type`                             | Read as `string`. Structured values are left out.                                                                                                                |
| Unknown attributes, `<desc>`, foreign namespaces    | Skipped                                                                                                                                                          |
| yEd node: label, geometry, fill, border, shape      | `label`, `position` (the center), `attributes['graphora:nodeSize']` and `attributes['graphora:style']`                                                           |
| yEd edge: label, line color and width               | `label` and `attributes['graphora:style']`                                                                                                                       |
| Other yEd graphics: bends, arrowheads, fonts, icons | Skipped                                                                                                                                                          |
| yEd groups, ports, hyperedges                       | The whole import fails. Ungroup in yEd before saving.                                                                                                            |

Call `loadGraph` without a layout run to keep the yEd positions. The values from
yEd are not scalar data, so `serializeGraphMl` rejects such a document. To save
it, declare keys and move the fields you need into `data`:

```ts
const output = serializeGraphMl({
  ...result.document,
  keys: [
    ...result.document.keys,
    { id: 'label', name: 'label', domain: 'all', type: 'string' }
  ],
  graph: {
    nodes: result.document.graph.nodes.map(({ id, label, data }) => ({
      id,
      data: { ...data, ...(label === undefined ? {} : { label }) }
    })),
    edges: result.document.graph.edges?.map(
      ({ label, attributes, data, ...edge }) => ({
        ...edge,
        data: { ...data, ...(label === undefined ? {} : { label }) }
      })
    )
  }
})
```

### Coordinates, card sizes and groups

| Input from the host or file                                                           | Import and export behavior                                                                                                              |
| ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Declared node keys for `x`, `y`, `width` and `height`                                 | Numeric values retain their declared type and key ID in `node.data`. The host can read them when creating positions or measuring cards. |
| Declared string key for a group ID                                                    | The value survives as ordinary data. The adapter does not resolve membership or enforce that the named group exists.                    |
| Application-specific scalar with a declared key                                       | Its name can be unfamiliar. The schema and effective value still survive the roundtrip. An undeclared key produces `GRAPHML_REFERENCE`. |
| A child `<graph>` inside a group node, a port, or structured geometry inside `<data>` | The whole import fails with `GRAPHML_UNSUPPORTED`. The issue identifies the enclosing item or data key when known.                      |

For example, a node with `<data key="w">80.25</data>` and a node key declared as
`<key id="w" for="node" attr.name="width" attr.type="double"/>` exposes
`node.data.w === 80.25`. Keep the source document when applying a host-specific
view. Export that document to retain the original exchange schema.

### Application templates and migration

The flat adapter can carry node and edge labels, card sizes, style values and
group identifiers through declared scalar keys. The host maps those fields to
its graph model and keeps the exchange document for export. A declared graph
key such as an integer `profileVersion` also roundtrips as ordinary data.
GraphML's XML declaration describes the syntax. The application must
interpret its own profile version, including files with no profile key.

For a flat template pilot, define the stable field IDs, supported profile
versions and explicit mappings for labels, size and style. Validate the whole
candidate and migrate only known older profiles before publishing one graph.
Future profile versions need a clear application error instead of a guessed
migration. The packed probe `node scripts/check-host-graphml.mjs` checks legacy
and future scalar values, existing style and size boundaries, and atomic
rejection of compounds and ports.

### Groups and ports

The GraphML adapter keeps the flat exchange boundary. A nested `<graph>` fails
at its owning group node, a `<port>` declaration fails at its owning node, and
`sourceport` or `targetport` fails at the edge. All three diagnostics use
`GRAPHML_UNSUPPORTED` and return only the failure result. Even a reference to a
missing port gets that code because port semantics are outside the subset.
Byte, element, depth and node limits still apply as input is read.

<a href="../../storybook/?path=/story/xml-exchange--graphml-compounds" target="_self">Inspect groups and ports in Storybook</a>.
The compound input uses stable group IDs and an explicit directed edge with
two named ports. The flat-prefix node makes it possible to check that a valid
prefix never becomes a partial document.

<<< ../../apps/storybook/src/recipes/graphml-exchange.ts#compound

```ts
import { parseGraphMl } from '@graphspotlight/adapter-graphml'

const result = parseGraphMl(graphMlCompoundSample)
if (result.ok) {
  console.log(result.document.graph)
} else {
  console.log(result.issues[0]?.code, result.issues[0]?.itemId)
  // GRAPHML_UNSUPPORTED, region-01
}
```

Native compound exchange would require a public hierarchy and port model,
scoped identity rules, checked endpoints and a writer that restores the same
structure. The existing `RawGraph` represents directed edges between nodes.
The Editing package attaches port geometry, direction and capacity through an
application-configurable attribute model. Turning a compound document into an
ordinary graph would lose relationships needed by the editor.

The separate template example in `examples/vanilla/graphml-profile/` shows
application-level opt-in. It pairs a flat GraphML document with a bounded,
versioned JSON sidecar that is bound to the XML by a digest. The application
requires both halves when the profile indicates a sidecar, and validates
group and port references before accepting either half. This keeps the native
adapter useful for flat exchange and gives a host a reversible format when it
can retain the pair. Adopt that host profile only when both sender and receiver
can preserve and validate the paired files.

Namespaces are recognized by URI. Only one flat graph is supported. Ports,
compound/nested graphs, hyperedges, locators and structured XML in a typed key
are rejected. Skipped content counts toward every limit below. An `xsi:schemaLocation` hint is reported and omitted, never fetched.
DOCTYPE/custom/external entities are prohibited. XML predefined/numeric
references and CDATA stay data; exported content is escaped, never raw markup.

Both functions return `ok: false` with bounded issues and no partial document/XML
on error. Codes distinguish syntax, unsupported structure, values, identity,
references, options and limits. The parser exposes no source-position API:
known item/key context is included without fabricated lines/columns. Successful
reports contain `dataEntries`, `normalizedNumericIds` and `generatedEdgeIds`.

| Option                                                                   | Default | Hard ceiling |
| ------------------------------------------------------------------------ | ------: | -----------: |
| `maxBytes`, UTF-8 input or output                                        |   2 MiB |        8 MiB |
| `maxElements`                                                            | 100,000 |      250,000 |
| `maxDepth`                                                               |       8 |           16 |
| `maxNodes`                                                               |  10,000 |       20,000 |
| `maxEdges`                                                               |  20,000 |       50,000 |
| `maxKeys`                                                                |     128 |          512 |
| `maxDataEntries`, including defaults                                     | 100,000 |      250,000 |
| `maxTextCharacters`                                                      |    1 Mi |         4 Mi |
| `maxValueCharacters`, one scalar                                         |   32 Ki |       128 Ki |
| `maxIdCharacters`, IDs/all attribute values including namespace metadata |   1,024 |        4,096 |
| `maxAttributes` per tag                                                  |      32 |           64 |
| `maxIssues`                                                              |     100 |        1,000 |

Counts are checked before adapter-owned accumulation, defaults before expansion,
and escaped output bytes before chunk append. UTF-8 bytes/XML characters are
checked before parser construction. Native parser bounds cover names, attribute
storage, depth and text; no document tree is built. This is bounded synchronous
string conversion, not a worker/stream/latency SLA. String callers own byte
decoding. The example checks file size and uses fatal UTF-8 decoding. XML1.0 /
UTF-8 declarations and an optional UTF-8 BOM are supported. Failure never becomes
a successful truncated document.

The adapter pins native ESM `@federicocarboni/saxe` 0.8.0 (Apache-2.0), with
registry SHA512 verified. It has no runtime dependencies and works under
Node/SSR without browser globals. Tests retain the concrete XML cases missed by
the rejected `sax` candidate. This is supported-subset validation, not full
GraphML/XSD validation. For static GEXF 1.3, see
[Exchange a static GEXF service graph](./gexf-exchange.md). Visual bindings
remain separate work.
