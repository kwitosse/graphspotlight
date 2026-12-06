# Harbor outage handover

In Storybook, open **Explore and filter → Incident investigation → Trace an
outage across map, time and log**. Find the last archived fault before the
07:00 UTC ferry alert. Change the window while the archive is loading to see
how the active query keeps ownership of the results.

The synthetic log, map, controls and request lifetime belong to the host.
The recipe validates the same source IDs as geographic anchors with
the public GraphSpotlight adapter. It uses the existing temporal helper
to limit all three views to the same half-open UTC window. The local map
is a schematic with native focusable markers.

Each native input submits a source ID, and the host emits one
`incident-selection-change` event per changed selection with `{id, source}`.
Rendering and archive replies never emit selection events. A hidden
selection stays in the host, and highlighting reappears when the window
contains it again. A reply from an earlier window is discarded. Pending
simulated requests and event listeners are cleared when the host unmounts.

To copy the executable example, retain these paths in a Vite ESM project:

- `examples/incident-investigation/index.html` and `main.ts`
- `apps/storybook/src/recipes/incident-investigation.ts` and `incident-investigation.css`
- `examples/shared/temporal-window.ts`

Install the matching public `@graphspotlight/core`, `@graphspotlight/engine`
and `@graphspotlight/adapter-maplibre` packages. Point Vite at the
example directory. No map tiles, API key or backend are needed. From the
GraphSpotlight repository, run `node scripts/check-incident-investigation-consumer.mjs`
to build, install and exercise the copied files against SDK tarballs.
