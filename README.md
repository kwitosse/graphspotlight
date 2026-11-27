# Graphora library workspace

Original Graphora implementation in this directory is licensed under the
[MIT License](./LICENSE), copyright Graphora contributors. Third-party code,
assets and notices retain their own terms; this does not license the repository's
research exports. Browser builds include original third-party attribution next
to their output. See [publishing readiness](../product/development/package-publishing-readiness.md)
for the separate npm ownership and release requirements.

Graphora brings interactive network graphs to JavaScript and React applications.
This directory contains the implementation, runnable examples and documentation.

[Live demo](https://graphora.194.164.194.141.sslip.io/react/explorer/index.html)
· [Docs](https://graphora.194.164.194.141.sslip.io/docs/)
· [Getting started](docs/getting-started/index.md)
· [Project status](docs/project-status.md)

**Development preview:** packages are not on npm, repository access is required
for local development, and all fourteen SDK packages remain at `0.0.0` under
MIT with separate third-party notices. APIs may change.

## Run the complete site

Use Node.js **22.13+** and pnpm **11.7.0**. The full build verifies example
datasets against earlier commits. If your checkout is shallow, run
`git fetch --unshallow origin` first. From this directory:

```bash
corepack pnpm install --frozen-lockfile
corepack pnpm --dir examples/geo-maplibre install --frozen-lockfile
corepack pnpm site:build
corepack pnpm exec vite preview --outDir dist/site --host 127.0.0.1
```

Open the printed URL for the landing page, docs and all examples. For a first
application, follow the [vanilla](docs/getting-started/vanilla.md) or
[React](docs/getting-started/react.md) guide. The
[dependency explorer guide](docs/guides/dependency-explorer.md) explains a complete
application using these packages.

## Development commands

| Command              | Purpose                                         |
| -------------------- | ----------------------------------------------- |
| `pnpm build`         | Build package JavaScript and declarations       |
| `pnpm test`          | Run unit and integration tests                  |
| `pnpm typecheck`     | Check packages and application TypeScript       |
| `pnpm lint`          | Check source with ESLint                        |
| `pnpm format`        | Check formatting without changing files         |
| `pnpm docs:dev`      | Develop the documentation site                  |
| `pnpm docs:build`    | Build the documentation site                    |
| `pnpm docs:api`      | Refresh the generated public API reference      |
| `pnpm site:build`    | Build and validate the complete deployable site |
| `pnpm test:e2e`      | Run browser checks against the complete site    |
| `pnpm release:check` | Run the full local release gate                 |

The full `typecheck`, site build and release gate include the Geo example.
Install its separate frozen lockfile with the command above.

The full release gate also requires Python **3.10+**, Bash and a Unix environment
(Linux, macOS or WSL) for the deployment receiver tests and archive rehearsal.
Install Chromium first with `pnpm exec playwright install --with-deps chromium`.
If the environment already provides Chromium's OS dependencies, use
`pnpm exec playwright install chromium` to download only the browser version
required by the lockfile. For a read-only home directory, use
[the contributor cache setup](../CONTRIBUTING.md#run-it-locally).

See [deployment](deploy/README.md) for hosting and rollback. Running a build or
release check does not publish npm packages.

## Packages

The engine works independently of React. Optional packages can be used when an
application needs their specific functionality.

| Package                        | Responsibility                                                |
| ------------------------------ | ------------------------------------------------------------- |
| `@graphora/core`               | Graph data, selectors, mutations, events and JSON interchange |
| `@graphora/engine`             | Runtime ownership, lifecycle and coordination                 |
| `@graphora/renderer`           | Canvas rendering, camera, themes and hit testing              |
| `@graphora/layouts`            | Layout interfaces, built-in layouts and Worker execution      |
| `@graphora/interactions`       | Input, selection, focus, dragging and exploration helpers     |
| `@graphora/react`              | React component, callbacks and engine ref                     |
| `@graphora/adapter-graphology` | Optional Graphology data bridge                               |
| `@graphora/analytics`          | Optional graph traversal and analysis helpers                 |
| `@graphora/adapter-csv`        | Optional CSV/TSV import                                       |
| `@graphora/adapter-graphml`    | Bounded GraphML interchange                                   |
| `@graphora/adapter-gexf`       | Static GEXF interchange                                       |
| `@graphora/adapter-maplibre`   | Geographic data and optional MapLibre presentation            |
| `@graphora/layer-minimap`      | Optional minimap layer                                        |
| `@graphora/layout-elk`         | Optional ELK Layered adapter (bring your own elkjs)           |
| `@graphora/spatial`            | Optional spatial (3D) view for XYZ and named-layer data       |
| `@graphora/export-browser`     | Explicit Node/Chromium export jobs                            |

## Find your way

- [Guides and concepts](docs/index.md) explain current behavior.
- [Examples](examples/README.md) are runnable applications tracked by the manifest.
- [Release notes](RELEASE_NOTES.md) describe the unreleased development preview.
- [Contributing](../CONTRIBUTING.md) covers setup and review expectations.
- [AGENTS.md](AGENTS.md) and [product specs](../product/specs/) guide implementation.
