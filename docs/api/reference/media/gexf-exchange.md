---
title: Import and Export GEXF in TypeScript
description: Read and write a static subset of GEXF 1.3 in TypeScript, with validation, size limits and preserved node and edge IDs.
---

# Exchange a static GEXF service graph

The optional `@graphspotlight/adapter-gexf` package reads static GEXF 1.1 to 1.3 and writes GEXF 1.3, with size limits. Use it to
exchange service graphs with other tools. Failed validation returns issues and
no partial graph, so apply only a successful parse result. [Try service exchange](../../vanilla/gexf/index.html).

```ts
import { parseGexf, serializeGexf } from '@graphspotlight/adapter-gexf'
const result = parseGexf(xml)
if (result.ok) {
  engine.loadGraph(result.document.graph)
  // Application-owned display layout, separate from the exchange document.
  await engine.runLayout({ fitToView: true })
  const output = serializeGexf(result.document)
  if (output.ok) saveText(output.xml)
} else showIssues(result.issues, result.issuesTruncated)
```

## Files from Gephi and NetworkX

These files import without an option, including the older namespaces Gephi and
NetworkX write. The `viz` module maps to the graph:

| In the file                 | Result                                                  |
| --------------------------- | ------------------------------------------------------- |
| `viz:position` x and y      | `position`                                              |
| `viz:color` of a node, edge | `fill` or `stroke` in `attributes['graphora:style']`    |
| `viz:size`                  | `radius` in `attributes['graphora:style']`              |
| `viz:shape` of a node       | `shape`, for `disc`, `square`, `triangle` and `diamond` |
| `viz:thickness`             | `strokeWidth` in `attributes['graphora:style']`         |
| z, images, edge line styles | Skipped                                                 |
| Lists and other types       | Kept as text in a `string` attribute                    |
| `NaN` and infinity          | Left out, or a failure when the attribute has a default |
| Parallel edges, no `kind`   | Imported. Export needs a kind for each, see below       |
| Dynamic or nested graphs    | The whole import fails                                  |

A successful result lists everything that was skipped or changed in `issues`,
each with `severity: 'info'`. One entry stands for all places of the same kind:
it names the first item and the count.

Call `loadGraph` without a layout run to keep the positions. Gephi draws y
upward and GraphSpotlight downward. The values stay as they are in the file, so
negate y before loading if the picture should match Gephi:

```ts
const nodes = result.document.graph.nodes.map((node) =>
  node.position
    ? { ...node, position: { x: node.position.x, y: -node.position.y } }
    : node
)
engine.loadGraph({ ...result.document.graph, nodes })
```

Export writes the same visual fields back. Other attributes, other style fields
and colors not written as `#rrggbb` or `rgba(r, g, b, a)` fail. NetworkX
multigraphs carry no edge kinds. Set them before export:

```ts
const edgeMetadata = Object.fromEntries(
  (result.document.graph.edges ?? []).map(({ id }) => [
    id,
    { ...result.document.edgeMetadata[String(id)], kind: String(id) }
  ])
)
serializeGexf({ ...result.document, edgeMetadata })
```

## The document

`GexfDocument` contains `graph`, `attributes`, `edgeDefault`, `edgeMetadata` and
optional `meta`. Data maps use schema IDs, not display titles. Node/edge schema
domains may reuse an ID. Defaults materialize into effective data; output may
omit values equal to defaults. Metadata supports creator, keywords, description
and a valid `YYYY-MM-DD` last-modified date.

ID namespaces are independent. Import retains textual IDs, including empty
strings and leading zeros. Numeric GraphIds export as canonical strings with a
normalization count. Omitted edge IDs receive globally monotone collision-checked
`gexf:edge:N` IDs, reported as `generatedEdgeIds: [{ ordinal, id }]`. Export emits
those IDs; later imports are stable. These are adapter-generated source IDs,
not view-transform provenance.

Direction defaults to undirected when absent. Mixed directions, reverse directed
pairs, self-loops and parallel relationships are supported. For export, parallel
edges need explicit distinct `kind` strings; different IDs alone are insufficient. In this
**narrower conservative subset**, an undirected edge reserves both endpoint
orientations, so an overlapping directed edge also needs a distinct kind. Export
without the app's kind mapping fails rather than inventing a business type.
Mutual edges are unsupported; there is no implicit duplication.

`edgeMetadata[edgeKey]` preserves explicit kinds and optional finite double
weights, independently of data attributes named kind/weight. Missing weight has
GEXF's effective default one and stays omitted. These fields do not automatically
alter Core presentation, force parameters, activity flow or analytics.

String values preserve decoded whitespace and Unicode; booleans accept
true/false/1/0. XSD integer is an exact canonical decimal string of bounded
lexical length; long is an exact int64 decimal string. Float rounds to finite
binary32; double is a finite Number, including signed zero. Values are not
converted by guesswork. Token-valued labels/kinds collapse XML whitespace and report
normalizations. Character references preserve explicit attribute tabs/newlines;
literal whitespace follows normal XML attribute normalization.

Semantic roundtrip covers admitted IDs, topology, directions, schema/defaults,
effective values, labels, visual fields, meta and edge metadata. XML spelling, comments,
prefixes and explicit-versus-default syntax may change. Dynamics/time slices,
hierarchy/pid/parents and unsupported export fields fail explicitly. Export
accepts the narrower exchange model and rejects ports, tags, other attributes and
nested data. Construct an exchange subset
explicitly when needed. The example retains its canonical document separately
from display labels and positions.

Default/hard limits: input/output 2/8 MiB UTF-8; 100k/250k elements; depth 8/16;
10k/20k nodes; 20k/50k edges; 128/512 schema definitions across domains;
100k/250k entries including defaults; 1/4 Mi decoded text characters; 32/128 Ki
per scalar/default; 1024/4096 identity/attribute-value characters; 16/64
attributes per element; 100/1000 retained issues. Options may lower limits or
increase within hard ceilings. Expansion and escaped output are budgeted before
publication; limits never produce a successful truncated file.

The pure API accepts decoded strings. The browser checks file size before
reading, decodes UTF-8 fatally and accepts one leading BOM. XML1.0 UTF-8
declarations are allowed. Other processing instructions, DTDs and external
entities reject. Schema hints are inert, reported omissions; no URL is fetched.
Namespace-aware SAX owns XML grammar and runs the same permanent admission cases
as GraphML. No public parser source locations exist; diagnostics expose actual
context without invented line/column values. Full RNG/XSD validation, byte
streams, workers and visual roundtrip remain separate.
