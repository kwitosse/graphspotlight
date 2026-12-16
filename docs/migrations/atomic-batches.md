# Adopt atomic batches for an import chunk

Use this when one logical import adds several nodes and edges and must either
commit completely or preserve the previous graph. Individual `addNode`/`addEdge`
methods remain supported; this is an optional API migration, not a deprecation.

The real historical change is commit
[`4696fa07`](https://github.com/kwitosse/graphspotlight/commit/4696fa07a3c9be1c40df5e5882d8bf724992cfb0). Its parent exposed individual mutations;
that commit added `GraphStore.applyBatch`. Neither revision was an independently
published npm release. The runnable recipe targets today's packed public core
API and reproduces both application patterns; it does not pretend to install an
old registry package.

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
