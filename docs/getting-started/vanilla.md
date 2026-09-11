# Your first vanilla graph

This tutorial creates a Graphora view without a framework. It uses local
workspace packages because Graphora is not published to npm.

[Open the live vanilla example](../../vanilla/basic/index.html) or
[view its deployed source](../../source/examples/vanilla/basic/src/main.ts).

## 1. Prepare the workspace

From an authorized source checkout:

```bash
cd graph-library
pnpm install --frozen-lockfile
pnpm build
```

The workspace already contains the Vite application. Replace
`examples/vanilla/basic/index.html`, `examples/vanilla/basic/src/style.css`, and
`examples/vanilla/basic/src/main.ts` with the three snippets below. Keep the
checked-in `examples/vanilla/vite.config.ts`; it resolves the local workspace
packages.

## 2. Give the graph a real size

The renderer reads the container dimensions when it mounts. A container with no
height produces no useful drawing area.

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Graphora service dependencies</title>
  </head>
  <body>
    <div id="graph" aria-label="Service dependency graph"></div>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
```

```css
html,
body,
#graph {
  width: 100%;
  height: 100%;
  margin: 0;
}

#graph {
  min-height: 360px;
}
```

## 3. Create, mount, lay out, and destroy the engine

```ts
import { createGraphEngine } from '@graphora/engine'
import { createCircularLayout } from '@graphora/layouts'
import { CanvasGraphRenderer, createViewport } from '@graphora/renderer'

import './style.css'

const container = document.querySelector<HTMLDivElement>('#graph')

if (container === null) {
  throw new Error('Missing graph container.')
}

const engine = createGraphEngine({
  graph: {
    nodes: [
      { id: 'gateway', label: 'Gateway' },
      { id: 'orders', label: 'Orders' },
      { id: 'database', label: 'Database' }
    ],
    edges: [
      {
        id: 'gateway-orders',
        source: 'gateway',
        target: 'orders',
        directed: true
      },
      {
        id: 'orders-database',
        source: 'orders',
        target: 'database',
        directed: true
      }
    ]
  },
  renderer: new CanvasGraphRenderer(),
  layout: createCircularLayout({ radius: 120 }),
  viewport: createViewport({
    width: container.clientWidth,
    height: container.clientHeight
  }),
  theme: {
    backgroundColor: '#f8fafc',
    node: { fill: '#2563eb', radius: 22 },
    edge: { stroke: '#64748b', strokeWidth: 2 },
    label: { fill: '#0f172a', fontSize: 13 }
  }
})

engine.mount(container)
window.addEventListener('pagehide', () => engine.destroy(), { once: true })

void engine
  .runLayout({ fitToView: { padding: 48 } })
  .catch((error: unknown) => {
    engine.destroy()
    console.error(error)
  })
```

The viewport starts with the container's current size. The engine also observes
later container resizes when `ResizeObserver` is available. `runLayout()`
applies all returned positions and fits their bounds with 48 CSS pixels of
padding. `destroy()` disconnects resize observation, cancels pending renders,
unsubscribes engine listeners, and destroys the renderer.

## 4. Run it

The checked-in example can be started from `graph-library/`:

```bash
pnpm exec vite examples/vanilla/basic \
  --config examples/vanilla/vite.config.ts
```

Add [pointer interactions](../guides/interactions.html), try another
[layout](../guides/layouts.html), or apply [data-driven styles](../guides/styling.html).
For exact methods and option types, use `GraphEngine`, `CanvasGraphRenderer`,
and `RawGraph` in the [API reference](../api/reference/index.html).
