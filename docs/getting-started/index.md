# Getting started

Graphora is a preview graph visualization library for interactive network and
dependency views. The framework-independent engine coordinates graph data, a
Canvas renderer, layouts, viewport state, and interaction state. React is a
thin binding over the same runtime.

## Choose your first graph

<div class="start-paths">
  <a href="./vanilla.html"><strong>JavaScript / TypeScript →</strong><span>Display a graph in TypeScript with a small local mount helper.</span></a>
  <a href="./react.html"><strong>React →</strong><span>Render the same graph with a component and automatic cleanup.</span></a>
</div>

Both paths start with **Gateway → Orders → Database**. Add a fourth service in
the live preview. Follow four tasks in each guide: display the graph, respond
to a node, load your data, and color by data.

**Just exploring?** The [dependency explorer](../../react/explorer/index.html)
runs in your browser without installation or repository access.

## Run the starter in your own app

**Already have matching preview tarballs?** Use the
[standalone installation path](./isolated-consumers.md#install-a-supplied-preview-in-your-app)
for a new project or an existing app.

## Build from a source checkout

The `@graphora/*` packages are not published to npm. Building from source
requires access to the private repository. Package versions remain `0.0.0`.
The library workspace uses the MIT license; registry publication
and public source access remain separate release gates. Do not copy an
`npm install @graphora/...` command from an old preview page; it cannot install
the current workspace packages from the public registry.

With an authorized checkout, use Node.js 22.13 or newer and pnpm 11.7.0:

```bash
cd graph-library
pnpm install --frozen-lockfile
pnpm build
```

The example applications import the local workspace packages. Run one from
`graph-library/`:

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

See the [complete site setup](https://github.com/kwitosse/graph-tool-research/blob/main/graph-library/README.md#run-the-complete-site) to build the full gallery and docs.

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
