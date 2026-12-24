---
search: false
---

# 0006 Engine lifecycle event boundary

> Decision record. For current behavior, check the linked guides and public API.

**Status** — Implemented in the architecture hill climb for [SDK issue #7](https://github.com/kwitosse/graphspotlight/issues/7).

The baseline was the clean `a6ed4eb54f14ab27f5ecc05137554034ed068877`
worktree and the same revision on remote `main`. The engine already had
separate camera, rendering, view and layout modules. The remaining problem in
this slice was that those modules loaded mount and teardown code to publish
lifecycle events or check whether the engine was active.

The acceptance threshold was at most three direct runtime consumers of
`engine-lifecycle.ts` (seven at baseline), removal of that module from the
runtime cycle and an empty public API diff. The compatibility probes cover
observer order, layout cancellation, shared store cleanup and saved views.

## Ownership

`engine-lifecycle.ts` coordinates mount, container sizing, renderer teardown
and store subscription cleanup. `engine-lifecycle-events.ts` owns the listener
registries, reentrant event queue, observer error reporting and final destroy
notification. Layout code retains authority over when its terminal work is
complete. The dispatcher checks that boundary before sending
`engine:destroyed`.

## Measurements

The selected implementation is `8390fc79283e54e68415d401c2e4760576822609`.
The public shared-store regression was committed independently in `0eb4162`.

| Metric within `packages/engine/src`                 | Baseline | Selected |
| --------------------------------------------------- | -------: | -------: |
| Direct runtime importers of `engine-lifecycle.ts`   |        7 |        1 |
| Modules in the runtime strongly connected component |        8 |        7 |
| Mutually importing runtime pairs                    |       14 |       11 |
| Runtime import edges                                |      117 |      120 |
| Import edges including type-only declarations       |      204 |      206 |

`graph-engine.ts` is the sole runtime importer of the mount and teardown
module. The dispatcher has nine runtime importers and zero outgoing runtime
imports. The type-inclusive graph still has strongly connected components of
18 and two modules.

## Iterations

1. **Lifecycle event dispatch.** Move subscriptions, the queue and final event
   coordination to an internal dispatcher. The reduction in direct mount and
   teardown imports is 86%. Keep this change.
2. **Source change subscriptions.** An in-memory extraction of the constructor's
   two store observers would put source invalidation in one file. The candidate
   retains the original facade imports, adds six runtime edges and recouples
   the new source module to teardown for subscription cleanup. Discard it.
3. **Container resize observation.** An in-memory extraction of observer setup,
   measurement and disconnect would add two runtime edges for the new module.
   The remaining runtime cycle and teardown fan-in would stay at seven and
   one respectively. Discard it.

The second and third experiments were static dependency comparisons. The
selected implementation also passed the behavioral gates below.

## Extension probe

To investigate reentrant listeners, prototype an internal per-engine high-water
mark for the lifecycle queue. Initialize a counter to zero and update it with
`Math.max(previous, queue.length)` immediately after enqueue. Expose it only
to internal inspection. The baseline required editing `engine-state.ts` for
the counter and `engine-lifecycle.ts` for the enqueue path. The selected
implementation put both edits in `engine-lifecycle-events.ts`. Both in-memory
TypeScript overlays passed compilation. The measured effort is two production
files versus one. The counter was discarded after the experiment.

## Verification

The clean baseline built and passed 89 focused tests. The shared-store regression
also passed on baseline before the extraction. It verifies that a batch retires
stale layout work, that the derived view sees committed data, and that a store
can continue accepting writes after engine teardown.

The API comparison found the same 35 emitted runtime export names and
byte-identical contents for all 31 declaration files reachable from the
published `index.d.ts`. The package export map and saved-view implementation
files are byte-identical to baseline. The renderer and layout packages have an
empty diff.

The focused candidate comparison passed 129 tests across engine, lifecycle,
container resize, view, layout preview and layout abort suites. Run the
repository and packed consumer checks with Node 22.23.5 and pnpm 11.7.0.

```sh
pnpm build
pnpm typecheck
pnpm test
pnpm lint
pnpm format
pnpm docs:api:check
node scripts/first-graph-consumer-check.mjs dist/hillclimb-architecture/first-graph
```

To reproduce the dependency snapshot, run this from the repository root. Each
ordered pair of files counts once, including local re-exports. Type-only
declarations are omitted for the runtime graph.

```bash
python3 - a6ed4eb 8390fc7 <<'PY'
import re
import subprocess
import sys

root = "packages/engine/src"
pattern = r"""(?m)^(import|export)\s+(type\s+)?[^'"\x3b]*?\bfrom\s+['"]\./([\w-]+)\.js['"]"""

def git(*args):
    return subprocess.check_output(["git", *args], text=True)

for ref in sys.argv[1:]:
    files = git("ls-tree", "-r", "--name-only", ref, root).splitlines()
    imports = {f.rsplit("/", 1)[1][:-3]: re.findall(pattern, git("show", f"{ref}:{f}"))
               for f in files if f.endswith(".ts")}
    lifecycle = "engine-lifecycle"
    for runtime_only in (True, False):
        graph = {n: {t for _, kind, t in pairs if not (runtime_only and kind)}
                 for n, pairs in imports.items()}
        reachable = {}
        for module in graph:
            seen, todo = set(), list(graph[module])
            while todo:
                node = todo.pop()
                if node not in seen:
                    seen.add(node)
                    todo.extend(graph[node])
            reachable[module] = seen
        cycles = {tuple(sorted(t for t in reachable[n] if n in reachable[t]))
                  for n in graph if n in reachable[n]}
        mutual = sum(n in graph[t] for n in graph for t in graph[n]) // 2
        consumers = sorted(n for n in graph if lifecycle in graph[n])
        print(ref, "runtime" if runtime_only else "all", sum(map(len, graph.values())),
              "edges,", mutual, "mutual pairs")
        print("teardown consumers", consumers, "cyclic components", sorted(cycles))
PY
```

## Revisit

If the remaining cycle becomes a bottleneck, test whether a narrow view
publication dependency can remove a reciprocal edge between view refresh and
layout artifact invalidation. Use the existing stale-layout and saved-view tests
to verify publication order before widening that change.
