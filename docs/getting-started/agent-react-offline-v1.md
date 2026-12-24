---
search: false
---

# GraphSpotlight React offline preview v1

This guide travels with the React starter source archive and six preview tarballs from one SDK commit. Check the full source commit in `revision.txt` (or the `revision` field in an alpha candidate's `candidate.json`). From the artifact directory, run `shasum -a 256 -c SHA256SUMS` or `sha256sum -c SHA256SUMS` against the supplied manifest. Keep one matching tarball for each of `core`, `engine`, `interactions`, `layouts`, `renderer` and `react`. Keep the lockfile with that set.

In an existing app with React, React DOM, TypeScript and Vite available, install all six local paths in one command. Use `--offline` if the app's external dependencies are already cached. A fresh machine also needs matching host dependencies in its local cache or supplied as local artifacts. Read the public entry points in `node_modules/@graphspotlight/<package>/package.json` under `exports` and follow their declaration paths. Import using the `@graphspotlight/<package>` name.

## Render and connect an edge

Extract the supplied React starter with `tar -xf react-source.tar`. Its entry is `examples/react/quick-start/src/main.tsx` and its fixture is `examples/shared/quick-start.ts`. Give the host a nonzero width and height. Try Gateway → Orders → Database, then click a real edge.

For a typed graph with `data.utilization` on its edges, put the resolver at module scope. Use the selected ID to read the application record. This example assumes `graph` has type `RawGraph<unknown, LinkData>` from `@graphspotlight/core`.

```tsx
import * as React from 'react'
import type { GraphId, RawGraph } from '@graphspotlight/core'
import { Graph } from '@graphspotlight/react'
import { createWaterpipeEdgeVisual } from '@graphspotlight/renderer'

type LinkData = { utilization: number }

const visuals = {
  edge: createWaterpipeEdgeVisual<unknown, LinkData>({
    utilization: 'utilization',
    width: 18
  })
}

export function DependencyView({
  graph
}: {
  graph: RawGraph<unknown, LinkData>
}) {
  const [selectedId, setSelectedId] = React.useState<GraphId>()
  const selected = graph.edges?.find((edge) => edge.id === selectedId)

  return (
    <>
      <Graph
        ariaLabel="Service dependencies"
        graph={graph}
        graphUpdatePolicy="preserve"
        style={{ width: '100%', height: 360 }}
        visuals={visuals}
        onSelectionChange={({ selectedEdgeIds }) =>
          setSelectedId(selectedEdgeIds[0])
        }
      />
      <aside aria-label="Dependency details">
        {selected && `${selected.id}: ${selected.data?.utilization ?? 0}%`}
      </aside>
    </>
  )
}
```

For a Waterpipe paint check, add `data.utilization` to the copied fixture edges.
Try 72% turquoise fill for Gateway → Orders and an empty channel at 0%
for Orders → Database. Inspect the clicked edge in the host panel. Add Payments using the same IDs and utilization fields for existing edges. Read `GraphRef.getSelection()` and `getViewport()` before and after to confirm the selected edge and non-default camera are retained.

## Diagnose a blank canvas

Check the Canvas and host's computed dimensions, then read browser errors. If mounting fails with an invalid edge, pass the same synthetic input to the public `validateRawGraph` from `@graphspotlight/core`. Inspect the thrown `GraphError.issues` for the `field` and `message`, then match the failing `source` or `target` to an existing node ID. Keep the app's graph IDs stable when repairing upstream mapping.

Use the app's strict TypeScript check and production build. The browser check needs an actual Canvas paint and click with no page errors. Record the commands and observed results with the artifact revision.
