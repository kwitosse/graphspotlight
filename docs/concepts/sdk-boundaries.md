# SDK boundaries and compatibility notes

Check which tasks GraphSpotlight handles and which your application owns. These
notes describe the current preview, not a stable API.

Use this page when adapting an existing graph screen, reviewing a change that
touches several packages, or deciding whether a feature belongs in the SDK.
The package declarations and linked guides describe the current preview. These
notes do not announce a registry release.

## The app owns the workflow

GraphSpotlight provides graph data primitives, layout, drawing, picking and
interaction. The app owns queries, permissions, business rules, labels' domain
meaning and what happens when a user opens details. For example, the SDK can
detect cycles or show a dependency path; it does not decide whether a production
dependency violates a team's policy.

Use stable source IDs to connect selections to app data. Do not use a label,
array position or a derived edge ID as an application record key. A Waterpipe
overlay can anchor an accessible action to a selected relationship, but the app
still owns the action and its detail panel. Where several original edges share a
visual representation, use the reported provenance and make the selected
original relationship explicit.
See [custom Canvas visuals and edge overlays](custom-canvas-visuals.md#svg-and-html-edge-overlays)
and the [installed React adoption guide](../getting-started/agent-start.md).

## Data, layout and views have different lifetimes

- **Reconcile a new result by ID.** Retain positions and exploration state without
  substituting a second source store. A reconcile operation replaces each matched
  record as supplied; it is not a field patch. Use a low-level batch for
  field-only edits, and use upsert for partial results. See
  [data reconciliation](data-reconciliation.md).
- **Place new nodes deliberately.** Loading source data and computing positions
  are separate operations. An optional layout update controller is manual by
  default; it can place additions or release a bounded set of old nodes when
  configured. Cancelling placement does not roll back committed source data.
  See [layout update policy](layout-updates.md).
- **Keep saved views compatible.** A saved view holds camera, positions, selection
  and view configuration, not business data or an undo log. Restore against the
  current source graph, preserve newly added records, and surface missing
  references. Do not rename persisted keys or schema identifiers as part of a
  package or brand rename. See [saved views](saved-views.md) and
  [version policy](../versioning.md#deprecation-and-saved-data).

Nested attribute values and opaque `data` remain borrowed. Treat them as
immutable once passed into the store. The store freezes records and the
attribute container. For a nested edit, supply a replacement value through a
store mutation so the version, subscribers and derived views reflect the change.

Store observers run synchronously. A throwing listener can interrupt other
listeners after the source change has already committed. An engine using the
matching Core package still reconciles the committed source. Handle the original
error and reread the source version before deciding whether to retry.

## Three regressions worth keeping in mind

| Situation                                                       | Current contract                                                                                                                                                                                                               | What to verify                                                                                                                                                                                                          |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A graph is too large to fit above the current zoom floor        | Fit can lower the floor by default. Use `belowMinZoom: 'clamp'` only when the floor must be kept, and expect some of the bounds to remain outside the viewport.                                                                | [Viewport model](rendering-and-layouts.md#viewport-model); `tests/viewport-model.test.ts` and `tests/fit-rendered-extent.test.ts`.                                                                                      |
| A graph host has only `min-height` and also contains in-flow UI | The canvas must not grow the observed host on every resize. Give the graph a usable size and keep surrounding app UI in an explicitly sized layout.                                                                            | [Sizing troubleshooting](../troubleshooting.md); `tests/engine-container-resize.test.ts`.                                                                                                                               |
| A sync-layout app has no reason to bundle browser Workers       | Import synchronous layouts from `@graphspotlight/layouts` and browser Worker factories from `@graphspotlight/layouts/browser`. Do not deep-import `dist/` or drop package-owned Worker entry points from the bundler contract. | [Installed consumers and Workers](../getting-started/isolated-consumers.md); `pnpm consumer:first-graph:check` for installed app behavior, and `node scripts/adopt14-react-consumer.mjs` when checking bundle emission. |

## Optional is not the default

- **Editing** is an opt-in extension; a viewer remains a viewer unless editing
  is enabled. The app still owns permission checks and persistence.
  See [editing](../guides/editing.md).
- **Geographic presentation** uses an app-owned MapLibre map. The topology
  camera and positions are separate. Missing or unsupported coordinates do not
  become invented locations. The supported flat overlay does not imply general
  3D globe, terrain or tilted-map support. See the
  [MapLibre overlay contract](../guides/maplibre-overlay.md).
- **Spatial and GPU paths** are experimental. Use the [spatial
  view](spatial-graphs.md) for supplied XYZ coordinates or named layers, not as an
  automatic replacement for 2D exploration. Keep Canvas/CPU as the default until
  the [GPU path](../guides/gpu.md) is measured on representative hardware and
  supports the visuals and interactions the host needs.
- **Evidence has a scope.** A software-GL run, fixture or browser smoke test
  does not establish a device-wide performance or accessibility guarantee.
  See [project status](../project-status.md) for the current boundaries.
