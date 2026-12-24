---
title: Import and Export GEXF in TypeScript
description: Read and write a static subset of GEXF 1.3 in TypeScript, with validation, size limits and preserved node and edge IDs.
---

# Exchange a static GEXF service graph

The optional `@graphspotlight/adapter-gexf` package reads and writes a static subset of GEXF 1.3 with size limits. Use it to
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
pairs, self-loops and parallel relationships are supported. Parallel edges need
explicit distinct `kind` strings; different IDs alone are insufficient. In this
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
binary32; double is a finite Number, including signed zero. Nonfinite values,
lists, bigdecimal/biginteger/short/byte/char/anyURI and type inference are outside
this slice. Token-valued labels/kinds collapse XML whitespace and report
normalizations. Character references preserve explicit attribute tabs/newlines;
literal whitespace follows normal XML attribute normalization.

Semantic roundtrip covers admitted IDs, topology, directions, schema/defaults,
effective values, labels, meta and edge metadata. XML spelling, comments,
prefixes and explicit-versus-default syntax may change. Dynamics/time slices,
hierarchy/pid/parents, viz namespaces, foreign extensions and unsupported export
fields fail explicitly. Export accepts the narrower exchange model and rejects
Core positions/ports/attributes/tags and nested data. Construct an exchange subset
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
