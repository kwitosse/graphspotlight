---
title: Import Nodes and Edges in One Atomic Step
description: Add several nodes and edges to a graph in one step that either succeeds completely or changes nothing.
---

# Adopt atomic batches for imports

Add several nodes and edges in one step that either fully succeeds or changes
nothing. Use it when one logical import must not leave a partial graph. Individual `addNode`/`addEdge`
methods remain supported; this is an optional API migration, not a deprecation.

`GraphStore.applyBatch` was added after the individual mutation methods. Neither
state was an independently published npm release. The runnable recipe targets
today's packed public core API and reproduces both application patterns; it does
not install an old registry package.

## Before and after

The complete application-owned recipe below exports both functions. The checker
compiles this same source file rather than maintaining a second code sample.

<<< ../recipes/migrate-atomic-batch.ts

For two new nodes and one valid edge, final graph data match. The individual
pattern emits three `graph:changed` events and advances three versions. The batch
emits one and advances one version. Applications that use intermediate graph
states or count per-item change notifications must adjust that logic; batch
adoption intentionally changes the transaction boundary.

If the final edge references a missing node, the individual pattern has already
committed its preceding nodes. The batch throws `GraphError` without changing the
snapshot, version or change-event count. Do not catch that error and then replay
individual operations: doing so would discard the all-or-nothing requirement.
An empty batch is a no-op. Duplicate node IDs are rejected rather than treated
as updates; use explicit update operations when that is your intended import
policy.

## Run against actual installed artifacts

From a clean authorized checkout using the repository toolchain:

```sh
pnpm consumer:migration:check /tmp/graphora-batch-migration.json
```

The checker builds and packs the workspace, installs real tarballs offline into
a temporary project outside the checkout, compiles the **unchanged recipe** with
strict NodeNext declarations and executes it. Only core and TypeScript are direct
consumer dependencies. It verifies installed core resolution, successful graph
equivalence, three versus one change events, version advancement, immutable input,
missing-endpoint rollback, legacy partial commit, empty-batch data/version and node/edge-array identity and
rejected duplicate input. The output records the exact source revision, recipe
hash, artifact hashes and installation/check results. Temporary consumers are
removed after the run. The regular documentation consumer gate executes the same
migration check inside its existing isolated installation, so the common release
gate covers the recipe without a second package build/install cycle.

This verifies the headless store migration. It makes no browser-rendering,
performance, historical-package, registry-publishing or provenance claim. See the
[version policy](../versioning.html) for how future breaking changes must be
announced.
