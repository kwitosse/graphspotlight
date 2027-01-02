---
title: Install GraphSpotlight With npm
description: Install GraphSpotlight in a new or existing React, TypeScript or Next.js app. Covers workers, base paths and a content security policy.
---

# Install GraphSpotlight

Install GraphSpotlight from npm in a new or existing app. This page also covers
workers, Next.js and a content security policy. All 27 packages are on npm as
`0.1.0-alpha.11`. If you received tarballs instead, see
[Install from tarballs](./preview-tarballs.md).

| You use                   | You need                                                                                                                                               |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| React                     | `@graphspotlight/react` and `@graphspotlight/layouts`. Add a package when you import from it.                                                          |
| TypeScript or JavaScript  | `@graphspotlight/core`, `engine`, `interactions`, `layouts` and `renderer`                                                                             |
| Vue, Svelte or Angular    | The package for your framework and `@graphspotlight/layouts`. See the quickstart for [Vue](./vue.md), [Svelte](./svelte.md) or [Angular](./angular.md) |
| Maps, CSV, GraphML or GPU | The core packages and one optional package for each. [Packages](../api/README.md) lists them.                                                          |

## Try it in the browser

[Open the React starter in StackBlitz](https://stackblitz.com/github/kwitosse/graphspotlight/tree/main/examples/starters/react)
or the starter for [Vue](https://stackblitz.com/github/kwitosse/graphspotlight/tree/main/examples/starters/vue),
[Svelte](https://stackblitz.com/github/kwitosse/graphspotlight/tree/main/examples/starters/svelte),
[Angular](https://stackblitz.com/github/kwitosse/graphspotlight/tree/main/examples/starters/angular)
or [TypeScript](https://stackblitz.com/github/kwitosse/graphspotlight/tree/main/examples/starters/vanilla).
They install the published npm alpha. Edit `src/graph.ts` to show your own nodes
and edges.

## Run the starter in a new project

Use Node.js 22.13+ and npm. For a new project, create a Vite app first. It
includes the dev server, TypeScript and an `index.html`. In an existing app, skip
that command and only install the packages.

The commands install the newest release. `--save-exact` records its version in
your project.

[Vanilla](#vanilla) · [React](#react)

### Vanilla

```sh
npm create vite@latest my-graph -- --template vanilla-ts
cd my-graph
```

<pre><code>npm install --save-exact @graphspotlight/core @graphspotlight/engine @graphspotlight/interactions @graphspotlight/layouts @graphspotlight/renderer</code></pre>

Copy the four files from the [Vanilla starter guide](./vanilla.md#_2-draw-the-graph),
then run `npm run dev`.

### React

```sh
npm create vite@latest my-graph -- --template react-ts
cd my-graph
```

<pre><code>npm install --save-exact @graphspotlight/react @graphspotlight/layouts</code></pre>

Copy the two files from the [React starter guide](./react.md#_2-draw-the-graph),
then run `npm run dev`. The Vite template already contains React and its types.
GraphSpotlight works with React 18.3 and 19, so an existing app keeps its version.

The [React quickstart](./react.md) and the [TypeScript quickstart](./vanilla.md)
contain every file you need. You can also copy a folder of `examples/starters` from the
[public repository](https://github.com/kwitosse/graphspotlight/tree/main/examples/starters)
and run `npm install` and `npm run dev` in it.

Commit `package.json` and `package-lock.json` together and use `npm ci` for
reproducible installs. You can also [run the starter from a source checkout](./index.md#build-from-a-source-checkout).

Open the URL Vite prints and click a service. To use your own data, edit
`src/graph.ts`. `npm run build` type-checks the starter and builds it.

## Next.js client recipe

The React package is marked as client code, so a server component can import
`Graph` and pass it data. The [Next.js guide](./nextjs.md) shows a first graph.
Functions cannot cross from the server to the client. For callbacks, a `layout`,
a ref or `styleRules` with functions, write a client component of your own. This
one also arranges the nodes in a worker.

Copy this component into your client code. Keep the `'use client'` directive
above the imports, and pass your own theme or leave `theme` out:

<<< ../../scripts/consumer-fixtures/GraphClient.tsx

A server component passes the graph data and gives the graph a height:

```tsx
import { GraphClient } from './GraphClient'

export default function Page() {
  return (
    <section style={{ height: 360 }}>
      <GraphClient
        graph={{
          nodes: [{ id: 'gateway' }, { id: 'orders' }],
          edges: [{ id: 'go', source: 'gateway', target: 'orders' }]
        }}
      />
    </section>
  )
}
```

Pass only data from the server. Refs and callbacks belong to a client component.
The server renders an empty, labelled container, and the canvas and the layout
worker start in the browser. The component creates its layout inside an effect
and disposes it there, so it also works under React's StrictMode.

This recipe is type-checked, rendered in Node and mounted in a browser. It has
not been tested with every Next.js version. The Next.js guides explain the
[client directive](https://nextjs.org/docs/app/api-reference/directives/use-client)
and [server and client components](https://nextjs.org/docs/app/getting-started/server-and-client-components).

## Assets, base paths and CSP

Give the element around the graph a real height. The graph fills it, unless a
class or style gives the graph its own size. When you
move a built app, keep all files your bundler writes, including the worker files.
If the app runs under a path such as `/tools/`, set the bundler's base path to
the same value.

GraphSpotlight works with this content security policy:

```text
default-src 'none'; script-src 'self'; worker-src 'self';
style-src 'self'; img-src 'self'; connect-src 'self';
base-uri 'none'; object-src 'none'
```

Neither `unsafe-inline` nor `unsafe-eval` is needed. We checked this policy in
Chromium with React, Vue and Svelte, the controls, minimap and timeline, a layout
in a worker, image export, HTML nodes, the ELK layout and the WebGL renderer. The
3D view, the graph editor, Angular and the map adapter were not part of that
check.

- `worker-src 'self'` is only needed for a layout in a worker. The automatic
  layout runs without one.
- Add `data:` to `img-src` to show an exported `dataUrl` in an `<img>`, or when your
  own node images are data URLs. A download link does not need it.
- Add your own data sources, image hosts and map providers.
- **Server rendering.** The browser drops the `style` attributes of server HTML
  and reports each one as a violation. The graph sets its own styles again when it
  starts, so it still looks right. Give your own elements their size with a class
  instead of a `style` attribute.
- **Svelte.** The components report `style-src-attr` violations when they start.
  The graph still works. Add `style-src-attr 'unsafe-inline'` if you want an empty
  report.
- **Trusted Types.** `require-trusted-types-for 'script'` blocks the workers that
  GraphSpotlight starts by default, and `onError` receives the error. Pass your own
  `workerFactory`, or use a layout without a worker.
