# Getting started

Render three services and their directed dependencies. Click **Gateway → Orders**
to see the relationship in an inspector. Add **Payments** and keep that selection
while the graph updates.

## Choose your first graph

<div class="start-paths">
  <a href="./vanilla.html"><strong>JavaScript / TypeScript →</strong><span>Display a graph in TypeScript with a small local mount helper.</span></a>
  <a href="./react.html"><strong>React →</strong><span>Render the same graph with a component and automatic cleanup.</span></a>
</div>

GraphSpotlight handles rendering, layout, picking, selection and view updates. Your
app fetches data, maps business records to graph IDs, owns dependency rules
and renders the inspector. Both examples use the same service records.

[Explore the commerce sample first](../../react/explorer/index.html) ·
[Compare graph libraries](../compare/)

## Run the starter in your own app

**Already have matching preview tarballs?** Use the
[standalone installation path](./isolated-consumers.md#install-a-supplied-preview-in-your-app)
for a new project or an existing app.

## Build from a source checkout

The `@graphspotlight/*` packages are not published to npm. Building from source
requires access to the private repository. Package versions remain `0.0.0`.
The library workspace uses the MIT license; registry publication
and public source access remain separate release gates. Do not copy an
`npm install @graphspotlight/...` command from an old preview page; it cannot install
the current workspace packages from the public registry.

With an authorized checkout, use Node.js 22.13 or newer and pnpm 11.7.0:

```bash
pnpm install --frozen-lockfile
pnpm build
```

The example applications import the local workspace packages. Run one from
the repository root:

```bash
pnpm exec vite examples/vanilla/quick-start \
  --config examples/vanilla/vite.config.ts
```

Vite prints the local URL. To use the React example instead, replace the final
command with:

```bash
pnpm exec vite examples/react/quick-start \
  --config examples/react/vite.config.ts
```

The complete [examples catalog](../examples/) links every live preview and its
source. Exact public signatures are in the
[generated API reference](../api/reference/index.html).

For all example previews and downloadable source archives, build the full site
from the repository root:

```bash
pnpm --dir examples/geo-maplibre install --frozen-lockfile
pnpm site:build
```

Serve `dist/site` at a local HTTP origin. The VitePress-only dev server serves
the docs app. The embedded examples and source archives come from the assembled site.

## What the preview includes

The current implementation includes normalized graph data, Canvas 2D drawing
and picking, circular, force, grid, and hierarchical layouts, viewport helpers,
pointer interaction helpers, a React component, image export, basic analytics,
and focused graph transformations. See [project status](../project-status.html)
for the evidence and current limits.

## Installed package and Worker checks

Use the [isolated consumer guide](./isolated-consumers.md) for real local tarball
installation, npm/pnpm, strict package types, SSR/client boundaries and separately
built root/subpath Worker apps. The reports identify their tested revision;
package names do not imply a published registry release.

- [Integrate with a coding agent](./agent-start.md)
