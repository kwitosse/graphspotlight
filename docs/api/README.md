---
title: API Packages and Entry Points
description: Find the entry points for the graph engine, renderer, layouts, interactions, file adapters and framework bindings.
---

# API and package entry points

Find exact signatures in the [generated API reference](./reference/index.html)
or use [Find an API by task](./tasks.md) for guided entry points.

The table follows the package export maps. Core packages carry the main SDK
API. Optional packages add specific capabilities. Experimental bindings and
extensions can change during the development preview. Read the
[version policy](../versioning.md) and
[installed-consumer guide](../getting-started/isolated-consumers.md) before
adopting a preview.

| Import                                                                                                            | Level        | Use                                                               |
| ----------------------------------------------------------------------------------------------------------------- | ------------ | ----------------------------------------------------------------- |
| [`@graphspotlight/core`](./reference/modules/_graphspotlight_core.html)                                           | Core         | Graph model, snapshots, validation, mutations and JSON            |
| [`@graphspotlight/engine`](./reference/modules/_graphspotlight_engine.html)                                       | Core         | Graph lifecycle, layout, rendering, derived views and diagnostics |
| [`@graphspotlight/renderer`](./reference/modules/_graphspotlight_renderer.html)                                   | Core         | Canvas drawing, picking, themes and bitmap/SVG export             |
| [`@graphspotlight/layouts`](./reference/modules/_graphspotlight_layouts.html)                                     | Core         | Built-in CPU layouts and layout contracts                         |
| [`@graphspotlight/layouts/browser`](./reference/modules/_graphspotlight_layouts.browser.html)                     | Core         | Browser Worker layout transports                                  |
| [`@graphspotlight/interactions`](./reference/modules/_graphspotlight_interactions.html)                           | Core         | Pointer and keyboard input, selection and exploration             |
| [`@graphspotlight/react`](./reference/modules/_graphspotlight_react.html)                                         | Core         | React Graph component, callbacks and engine ref                   |
| [`@graphspotlight/angular`](./reference/modules/_graphspotlight_angular.html)                                     | Experimental | Angular 20 standalone GraphComponent                              |
| [`@graphspotlight/svelte`](./reference/modules/_graphspotlight_svelte.html)                                       | Experimental | Svelte 5 Graph component                                          |
| [`@graphspotlight/vue`](./reference/modules/_graphspotlight_vue.html)                                             | Experimental | Vue 3 Graph component and composables                             |
| [`@graphspotlight/editing`](./reference/modules/_graphspotlight_editing.html)                                     | Experimental | Ports, edge editing, undo/redo and clipboard                      |
| [`@graphspotlight/spatial`](./reference/modules/_graphspotlight_spatial.index.html)                               | Experimental | 3D views for XYZ data or named layers                             |
| [`@graphspotlight/spatial/react`](./reference/modules/_graphspotlight_spatial.react.html)                         | Experimental | React SpatialGraphView                                            |
| [`@graphspotlight/renderer-webgl`](./reference/modules/_graphspotlight_renderer-webgl.html)                       | Experimental | WebGL2 rendering with Canvas fallback                             |
| [`@graphspotlight/layout-webgl`](./reference/modules/_graphspotlight_layout-webgl.html)                           | Experimental | GPU force layout with CPU fallback                                |
| [`@graphspotlight/layer-density`](./reference/modules/_graphspotlight_layer-density.html)                         | Experimental | Density overview layer                                            |
| [`@graphspotlight/adapter-csv`](./reference/modules/_graphspotlight_adapter-csv.html)                             | Optional     | CSV and TSV import                                                |
| [`@graphspotlight/adapter-graphml`](./reference/modules/_graphspotlight_adapter-graphml.html)                     | Optional     | Bounded GraphML import and export                                 |
| [`@graphspotlight/adapter-gexf`](./reference/modules/_graphspotlight_adapter-gexf.html)                           | Optional     | Static GEXF import and export                                     |
| [`@graphspotlight/adapter-diagram`](./reference/modules/_graphspotlight_adapter-diagram.html) | Optional | Mermaid flowchart and Graphviz import |
| [`@graphspotlight/adapter-graphology`](./reference/modules/_graphspotlight_adapter-graphology.html)               | Optional     | Graphology snapshot and pull bridge                               |
| [`@graphspotlight/adapter-maplibre`](./reference/modules/_graphspotlight_adapter-maplibre.index.html)             | Optional     | Geographic anchor validation                                      |
| [`@graphspotlight/adapter-maplibre/maplibre`](./reference/modules/_graphspotlight_adapter-maplibre.maplibre.html) | Optional     | Scoped integration with an app-owned MapLibre map                 |
| [`@graphspotlight/analytics`](./reference/modules/_graphspotlight_analytics.html)                                 | Optional     | Paths, traversal, flows and analysis                              |
| [`@graphspotlight/export-browser`](./reference/modules/_graphspotlight_export-browser.html)                       | Optional     | Explicit Node/Chromium PNG, SVG and PDF jobs                      |
| [`@graphspotlight/event-timeline`](./reference/modules/_graphspotlight_event-timeline.html) | Optional | Timeline of events next to the graph |
| [`@graphspotlight/layer-minimap`](./reference/modules/_graphspotlight_layer-minimap.html)                         | Optional     | Interactive minimap layer                                         |
| [`@graphspotlight/layout-elk`](./reference/modules/_graphspotlight_layout-elk.html)                               | Optional     | ELK Layered adapter with consumer-provided elkjs                  |

## Regenerate the reference

From the repository root with dependencies installed:

```sh
pnpm build
pnpm docs:api
pnpm docs:search
pnpm docs:api:check
pnpm docs:search:check
```

TypeDoc uses the public package entry points. The search bridge maps selected
functions to guide anchors. Review and stage the generated changes before
running the API freshness check, which compares the generated tree with the
Git index.
