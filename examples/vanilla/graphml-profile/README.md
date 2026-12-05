# Exchange a versioned GraphML template

This example is an application profile built on the public
`parseGraphMl` and `serializeGraphMl` entry points from
`@graphspotlight/adapter-graphml`. All data is synthetic. The SDK package
continues to accept its existing flat GraphML subset.

## Flat profile and migration

The profile uses standard GraphML `key` and `data` elements with stable key
IDs and typed scalar values. The reserved IDs are exactly the keys in the
table and the three legacy aliases below. Other scalar keys roundtrip as
opaque application data, including IDs with the `gs_tpl_` prefix such as
`gs_tpl_customer`. Their declarations, values and effective defaults survive
both legacy migration and current-profile import and export.

| Key ID                                    | Domain and type | Meaning                                                                     |
| ----------------------------------------- | --------------- | --------------------------------------------------------------------------- |
| `gs_tpl_version`                          | Graph, int      | Explicit value 2, or 1 for the legacy fixture                               |
| `gs_tpl_requires_sidecar`                 | Graph, boolean  | Explicit value in version 2 indicating whether the JSON partner is required |
| `gs_tpl_node_label`                       | Node, string    | Node label                                                                  |
| `gs_tpl_node_width`, `gs_tpl_node_height` | Node, double    | Optional positive dimensions, supplied together                             |
| `gs_tpl_node_fill`                        | Node, string    | Six-digit hex color                                                         |
| `gs_tpl_edge_label`                       | Edge, string    | Edge label                                                                  |
| `gs_tpl_edge_stroke`                      | Edge, string    | Six-digit hex color                                                         |
| `gs_tpl_edge_width`                       | Edge, double    | Positive stroke width                                                       |

Version 1 used `gs_tpl_title`, `gs_tpl_width_px` and `gs_tpl_height_px`.
Migration renames those three keys and their values, converts signed 32-bit
size declarations to double at the same magnitude, retains defaults, and
sets version 2 with the sidecar flag false. Both versions require an
explicit version field. A future version, a reserved key from another
version, a schema mismatch or an incomplete size pair rejects the template.
The base adapter remains available for files with no template version.

Node and edge IDs remain textual, including leading zeroes. The sample keeps
the same ID in separate node and edge namespaces, with parallel edges, a loop
and an undirected edge. Export requires explicit effective edge direction.
Position, label and style mappings for display belong to the application.
Export the exchange document rather than a decorated renderer snapshot.
Roundtrip is semantic, covering the effective scalar data and declared
schema. XML formatting, comments and numerical spelling can differ.

## Optional groups and port endpoint sidecar

A current GraphML file with `gs_tpl_requires_sidecar=true` must be opened with
its JSON partner. A file with the flag false is exchanged independently. The
sidecar uses fixed-size JSON arrays, so there are no object keys to duplicate
or silently override.

```text
[1, graphSha256, groups, ports, endpointAssignments]
group              [groupId, parentGroupId|null, directNodeIds]
port               [nodeId, portId]
endpointAssignment [edgeId, sourcePortId|null, targetPortId|null]
```

`graphSha256` is the lowercase SHA-256 of the UTF-8 GraphML emitted by the
flat serializer for the validated current document. Reopen canonicalizes the
GraphML through that same serializer before checking the digest. Formatting
changes such as a comment can survive pairing. Changing scalar data, IDs,
directions or topology, or pairing a different graph, fails. SHA-256 binds
the files together for exchange and does not authenticate their author.
Keep the version and pairing marker when moving data through other tools.
Those tools can handle the flat data while applications that implement this
profile can reconstruct the sidecar's structure.

The validator admits a forest of stable group IDs with one direct membership
per node. It checks parent existence and cycles, node ownership, unique
node-local port IDs, and at most one endpoint assignment per directed edge.
A port must belong to the actual source or target node of its edge. Parallel
edges and loops retain independent IDs. The sidecar is limited to 256 KiB of
UTF-8, 256 groups, 16 ancestors including the current group, 4,096 ports and
4,096 assignments. Group and port IDs are 1–128 characters from
`A–Z a–z 0–9 _ . : -`. Node and edge references are exact textual IDs from
GraphML. An invalid pair leaves the last opened template available for export.

The [compound GraphML issue](https://github.com/kwitosse/graphspotlight/issues/215)
also covers a common contract for native compound XML or package-level SDK
exchange. The example keeps its companion format application-owned. Port
geometry, role, ordering and editing behavior remain outside version 1 of the
sidecar. The validator proves a transport contract for identity and
references, without mapping them to a renderer or editing session.

## Run locally

```sh
pnpm build
pnpm exec playwright install chromium
node scripts/check-graphml-template-profile.mjs /tmp/graphml-template-browser.json
pnpm test tests/graphml-template-profile.test.ts tests/graphml-adapter.test.ts
```

The browser check builds and opens the same form the example uses. It covers
legacy import and export, paired nested import and export, and retention of the
last valid template after a failed import. To check installed SDK tarballs
without workspace aliases, copy `index.html` and `src/` into a consumer with
`@graphspotlight/adapter-graphml` installed and pass that directory as the next
script argument. The sidecar uses Web Crypto in Node or in a browser secure
context, such as localhost.
