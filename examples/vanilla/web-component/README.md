# Native Web Component with a separate layout Worker

This example is a small installed-package consumer for [#236](https://github.com/kwitosse/graphspotlight/issues/236). It uses synthetic service data, a native custom element and a Canvas renderer in an open Shadow DOM.

Copy `index.html`, `service-graph.ts` and `layout-worker.ts` into an empty app directory outside this repository. Install Vite 5.4.21 and TypeScript 5.9.3 as dev dependencies. Install the five matching SDK tarballs using the [installed consumer guide](../../../docs/getting-started/isolated-consumers.md). Run the following from the app directory:

```sh
npx vite build --base /preview/graph/
npx vite preview --base /preview/graph/
```

Open `/preview/graph/` on the preview server. **Run layout** starts a module Worker using the public `@graphspotlight/layouts/browser` adapter. Vite emits the app-owned `layout-worker.ts` as a separate asset and places its URL under the configured base. That entry uses `serveLayoutWorker` from `@graphspotlight/layouts`. Keep the emitted `assets` directory when serving the build. Preserve the SDK and third-party license notices when redistributing the app.

The component owns its node buttons and their accessible labels. The SDK owns the Canvas and the HTML layer container. Native click and Enter activate a node and emit a bubbling, composed `node-select` event with its stable ID. The outside app receives the event on the custom element. The layout buttons hand focus between Run and Stop as their enabled state changes.

**Stop layout** cancels the active job and keeps the last applied positions. **Detach graph** cancels any pending work, removes input handlers and disposes the Worker adapter and renderer. **Attach graph** mounts a fresh session on the same element. This sample restarts from its synthetic seed on reattach. An app that needs to retain graph state across disconnection must own that state.

## Packed acceptance

From the SDK checkout, run `node scripts/check-web-component-consumer.mjs`. The check builds and packs the SDK, installs the public entries in a temporary app, typechecks the copied sources and tests the Vite production build in Chromium. It checks the nested asset path, native focus and events, Worker completion and cancellation, and remount cleanup. Set `GRAPHORA_SDK_TARBALLS` to reuse a complete matching tarball set.

The evidence covers Chromium and Vite. Lit, framework wrappers, Webpack, stand-alone Rollup and server rendering have separate lifecycle and asset contracts that this test leaves open. Solid's reactivity and controlled selection remain part of [#205](https://github.com/kwitosse/graphspotlight/issues/205), and this example uses the isolated preview workflow from [#1](https://github.com/kwitosse/graphspotlight/issues/1) and [#4](https://github.com/kwitosse/graphspotlight/issues/4).
