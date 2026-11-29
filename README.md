# GraphSpotlight

A TypeScript library for drawing and interacting with node-link graphs. Use the
framework-independent engine or the React and Vue bindings. GraphSpotlight draws
and lays out your data; your application owns the surrounding UI.

**Private development preview.** The package names use `@graphspotlight/*`.
Nothing has been published to npm from this repository.

[React quickstart](docs/getting-started/react.md) ·
[Vanilla quickstart](docs/getting-started/vanilla.md) ·
[Guide for coding agents](docs/getting-started/agent-start.md)

## Develop locally

Use Node.js 22.13+ and pnpm 11.7.0.

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm --dir examples/geo-maplibre install --frozen-lockfile
corepack pnpm build
corepack pnpm test
```

See [AGENTS.md](AGENTS.md) for validation and the package boundaries. Original
SDK code is under the [MIT License](LICENSE). Third-party notices remain
applicable and are shipped with the corresponding packages or assets. See the
[launch checklist](docs/launch-checklist.md) for the separate public release.

## Packages

The engine works independently of React. Optional packages can be used when an
application needs their specific functionality.

| Package                              | Level        | Responsibility                                                        |
| ------------------------------------ | ------------ | --------------------------------------------------------------------- |
| `@graphspotlight/core`               | Core         | Graph data, selectors, mutations, events and JSON interchange         |
| `@graphspotlight/engine`             | Core         | Runtime ownership, lifecycle and coordination                         |
| `@graphspotlight/renderer`           | Core         | Canvas rendering, camera, themes and hit testing                      |
| `@graphspotlight/layouts`            | Core         | Layout interfaces and built-in layouts; Worker adapters on `/browser` |
| `@graphspotlight/interactions`       | Core         | Input, selection, focus, dragging and exploration helpers             |
| `@graphspotlight/react`              | Core         | React component, callbacks and engine ref                             |
| `@graphspotlight/vue`                | Experimental | Vue 3 `Graph` component and composables                               |
| `@graphspotlight/svelte`             | Experimental | Svelte 5 `Graph` component                                            |
| `@graphspotlight/angular`            | Experimental | Angular standalone `GraphComponent`                                   |
| `@graphspotlight/adapter-graphology` | Optional     | Graphology data bridge                                                |
| `@graphspotlight/analytics`          | Optional     | Graph traversal, paths, flows and analysis helpers                    |
| `@graphspotlight/adapter-csv`        | Optional     | CSV/TSV import                                                        |
| `@graphspotlight/adapter-graphml`    | Optional     | Bounded GraphML interchange                                           |
| `@graphspotlight/adapter-gexf`       | Optional     | Static GEXF interchange                                               |
| `@graphspotlight/adapter-maplibre`   | Optional     | Geographic data and MapLibre presentation                             |
| `@graphspotlight/layer-minimap`      | Optional     | Minimap layer                                                         |
| `@graphspotlight/layout-elk`         | Optional     | ELK Layered adapter (bring your own elkjs)                            |
| `@graphspotlight/export-browser`     | Optional     | Explicit Node/Chromium export jobs                                    |
| `@graphspotlight/editing`            | Experimental | Ports, edge reconnect/create/delete, undo/redo, clipboard             |
| `@graphspotlight/spatial`            | Experimental | Spatial (3D) view for XYZ and named-layer data                        |
| `@graphspotlight/renderer-webgl`     | Experimental | WebGL2 renderer backend with Canvas fallback                          |
| `@graphspotlight/layout-webgl`       | Experimental | GPU force layout with CPU fallback                                    |
| `@graphspotlight/layer-density`      | Experimental | Density overview underlay for very dense graphs                       |

**Core** packages carry the main API and follow the
[versioning policy](docs/versioning.md). **Optional** packages are stable
opt-ins that no core package imports. **Experimental** packages are opt-in and
may change between alpha releases; the GPU packages still need a measurement on
real hardware (#384) before `auto` or GPU layout is recommended.

## Find your way

- [Guides and concepts](docs/index.md) explain current behavior.
- [Examples](examples/README.md) are runnable applications tracked by the manifest.
- [Release notes](RELEASE_NOTES.md) describe the unreleased development preview.
- [Develop locally](#develop-locally) covers contributor setup.
- [AGENTS.md](AGENTS.md) guides implementation.
