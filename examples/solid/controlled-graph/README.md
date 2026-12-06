# Mount a GraphSpotlight graph in Solid

Add a cache to the service graph, select it from the Solid list, and focus it.
Unmount the graph, change the selection from the same list, and mount it again.
The Solid owner keeps the data and selection while the graph surface is absent.

The example uses the public Vanilla engine, Canvas renderer and DOM input.
Solid 1's `onMount` owns the mounted surface. Its cleanup detaches input
before destroying the engine. A tracked data effect updates the existing
input attachment. Canvas picks propose a selection to the Solid owner, and a
separate effect applies the controlled value back to the graph. The list and
focus button are ordinary Solid elements outside the canvas.

## Tested client setup

The example pins Solid **1.9.20**, Vite **5.4.21**, `vite-plugin-solid`
**2.11.17**, and TypeScript **5.9.3**. The entry mounts in a browser with
`solid-js/web` and starts SDK work after a DOM ref exists. For an SSR app,
use this pattern inside a client-only boundary. Solid 2, SolidStart
hydration and non-Vite bundlers require separate verification.

For a standalone project, copy `index.html`, `main.tsx`, `style.css`,
`vite.config.mjs` and `package.json`. Install the matching core, engine,
interactions, layouts and renderer tarballs from one revision using
[the isolated consumer instructions](../../../docs/getting-started/isolated-consumers.md).
Run `pnpm exec vite` in that project.

From the GraphSpotlight checkout with its workspace dependencies installed,
run the packed browser check:

```sh
pnpm --dir examples/solid/controlled-graph install --frozen-lockfile --ignore-scripts
node scripts/check-solid-host-consumer.mjs
```

It installs SDK tarballs and the pinned Solid runtime in a fresh temporary consumer,
checks its types and production bundle, then uses Chromium to verify
pointer selection, keyboard controls, focus, data updates, disposal and
remount at desktop and narrow widths. The test audits runtime resolution
and listener removal as well as the visible state.
