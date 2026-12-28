# Migration examples

The same small service map, once with another library and once with
GraphSpotlight. The [migration guides](../../docs/migrations/index.md) explain them.

| Library           | Before                         | After                         | Converter                      |
| ----------------- | ------------------------------ | ----------------------------- | ------------------------------ |
| React Flow        | `react-flow/before.tsx`        | `react-flow/after.tsx`        | `react-flow/convert.ts`        |
| Cytoscape.js      | `cytoscape/before.ts`          | `cytoscape/after.ts`          | `cytoscape/convert.ts`         |
| Sigma.js          | `sigma/before.ts`              | `sigma/after.ts`              | `sigma/convert.ts`             |
| vis-network       | `vis-network/before.ts`        | `vis-network/after.ts`        | `vis-network/convert.ts`       |
| react-force-graph | `react-force-graph/before.tsx` | `react-force-graph/after.tsx` | `react-force-graph/convert.ts` |
| yFiles            | In the guide                   | `yfiles/after.ts`             | `yfiles/convert.ts`            |
| GoJS              | In the guide                   | `gojs/after.ts`               | `gojs/convert.ts`              |

Build GraphSpotlight in the repository root, then start the pages:

```sh
pnpm install --frozen-lockfile && pnpm build
cd examples/migrations
pnpm install --frozen-lockfile
pnpm dev
```

Open <http://127.0.0.1:4191/react-flow/before.html> or any other page from the
table. `pnpm typecheck` and `pnpm test` check the converters and all pages
in Chromium. The other libraries are only installed in this folder. They are
not dependencies of GraphSpotlight. yFiles and GoJS need a license and are not
installed at all, so their "before" code was not run.
