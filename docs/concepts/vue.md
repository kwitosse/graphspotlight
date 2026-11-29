# Vue Binding

`@graphspotlight/vue` is a thin Vue 3 adapter over `GraphEngine`, built on the same
public engine, renderer and interaction contracts as the
[React adapter](./react.md). It adds no graph behavior of its own.

Use `Graph` when a Vue application wants GraphSpotlight to own the mounted graph view
while the app owns data, selection state and the surrounding UI.

## Minimal usage

The package ships render-function components, so it works with or without
single-file components and needs no Vue compiler at runtime.

```vue
<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { createCircularLayout } from '@graphspotlight/layouts'
import {
  Graph,
  useGraphSelector,
  type GraphExpose,
  type GraphSelectionState
} from '@graphspotlight/vue'

const graph = shallowRef({
  nodes: [
    { id: 'a', label: 'Alpha' },
    { id: 'b', label: 'Beta' }
  ],
  edges: [{ source: 'a', target: 'b', directed: true }]
})
const layout = createCircularLayout()
const selection = shallowRef<GraphSelectionState>()
const view = shallowRef<GraphExpose | null>(null)
const nodeCount = useGraphSelector(
  computed(() => view.value?.engine ?? null),
  (snapshot) => snapshot?.nodes.length ?? 0
)
</script>

<template>
  <Graph
    ref="view"
    :graph="graph"
    :layout="layout"
    fit-to-view-on-layout
    v-model:selection="selection"
    style="height: 480px"
    @node-click="(event) => console.log(event.nodeId)"
  />
  <p>{{ nodeCount }} nodes</p>
</template>
```

## Lifecycle

- **Mount:** one engine and one `CanvasGraphRenderer` (or `rendererFactory()`)
  per mounted host `div`. `ready` fires with the exposed handle.
- **Prop updates:** a new `graph` reference is loaded into the same engine and
  re-laid out (`graphUpdatePolicy: 'preserve'` keeps positions and viewport
  instead). `viewport`, `selection` and `highlight` update in place.
- **Recreation:** `layout`, `theme`, `interactionStyles` and `rendererFactory`
  have no live engine setter, so a new reference recreates the engine, exactly
  as in React. Keep these references stable (module scope, `shallowRef`,
  `computed`) to avoid needless recreation.
- **Resize:** the engine's own `ResizeObserver` follows the host size.
- **Dispose:** unmounting removes every DOM listener and destroys the engine. If
  application code destroys the engine directly, the component releases its
  runtime and the handle returns `null`.

## Props, events and handle

Props mirror the React `GraphProps` without the callback props: `graph`,
`graphUpdatePolicy`, `layout`, `layoutOptions`, `fitToViewOnLayout`, `theme`,
`interactionStyles`, `highlight`, `viewport`, `defaultViewport`, `selection`,
`defaultSelection`, `interactive`, `rendererFactory` and `ariaLabel`.

Callbacks become Vue events: `ready`, `graph-event`, `viewport-change`,
`update:selection` (for `v-model:selection`), `selection-change`,
`region-change`, `hover-change`, `node-click`, `edge-click`, `canvas-click`,
`node-drag-start`, `node-drag`, `node-drag-end`, `drag-group-reject`,
`long-press` and `error`. Long-press detection only runs while a `long-press`
listener is attached. Without an `error` listener, synchronous failures throw
into Vue's error handling.

With a `selection` prop the component is controlled: user input emits
`update:selection` and the view only changes when the owner commits it.

A template ref exposes `engine` (reactive), `getEngine`, `getViewport`,
`setViewport`, `fitToView`, `runLayout`, `clearPositionMemory`, `render`,
`getSelection`, `setSelection` and `clearSelection`.

## Composables

- `useGraphSelector(engine, selector, { isEqual })` returns a shallow ref that
  only changes when the selected value changes. `engine` may be a ref, getter
  or plain value; the subscription follows it and ends with the component scope
  or the engine.
- `useGraphExtension(engine, factory, { enabled })` installs a fresh extension
  per engine/factory, toggles it from a reactive `enabled` and disposes it with
  the scope.

## Current limits

There are no Vue counterparts yet for `GraphResultList` or the measured HTML
node layer. Use the framework-independent presenters from
`@graphspotlight/interactions` directly. Svelte and Angular remain integration
recipes on the vanilla engine; see
ADR 0070 (`product/decisions/0070-vue-binding-first-framework-wrapper.md` in the repository).

Runnable example: [Vue graph binding](../../vue/basic/index.html).
