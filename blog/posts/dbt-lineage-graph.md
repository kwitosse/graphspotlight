---
title: Build a lineage view from your dbt manifest
description: A React page that reads dbt's manifest, shows failed and slow models, and answers what breaks if you change one.
date: 2026-12-24
topic: Tutorial
cover: /blog/media/dbt-lineage-graph/cover.webp
coverAlt: A lineage graph from left to right. The model orders is selected, its 4 upstream and 4 downstream items are highlighted, and a panel lists the owners.
---

You want to change a column in `orders`. Before you do, you need to know which
models, dashboards and reports read from it, and whom to ask. dbt knows the
first half. Its docs site draws a lineage graph, and for browsing a project that
is often enough. The second half, such as the owning team or the monthly cost,
usually lives in your own data portal, and the docs graph does not read it.

dbt also writes everything that graph needs to a JSON file. This tutorial turns
that file into a React page of your own. Click a model below:

```demo
{ "src": "/blog/demos/dbt-lineage-graph/index.html", "title": "Lineage of a small dbt project", "height": 620, "phoneHeight": 760 }
```

The data comes from a real `dbt build` of dbt Labs'
[jaffle_shop_duckdb](https://github.com/dbt-labs/jaffle_shop_duckdb) sample
(Apache 2.0). We added a source, a snapshot, three exposures and six models to
it. One test fails on purpose, and one model contains extra work to make it
slow. Owners and costs are invented.

You need Node.js 20.19 or newer (on 22, at least 22.12), and a dbt project that
has been built once. You need no account.

## 1. Get the two files from dbt

Run `dbt build` in your project. If you have none at hand, use the sample with
Python and DuckDB:

```sh
git clone https://github.com/dbt-labs/jaffle_shop_duckdb
cd jaffle_shop_duckdb
python3 -m venv .venv
.venv/bin/pip install "dbt-core<2" dbt-duckdb
.venv/bin/dbt build
```

You should see `manifest.json` and `run_results.json` in the `target` folder.
The first describes the project, the second what happened in the last run.
`dbt build` puts models and tests in one file. Other commands overwrite
`run_results.json`: after `dbt test` it holds only the tests, and after
`dbt docs generate` it reports success even if the build before it failed. So
always run the script from step 2 directly after `dbt build`. It stops if the
file comes from another command.

We used dbt Core 1.12.8, which writes manifest schema v12 and run results
schema v6. According to
[dbt's documentation](https://docs.getdbt.com/reference/artifacts/manifest-json),
versions 1.8 to 2.0 all use manifest v12. These are the fields we rely on:

| File        | Field                                   | Used for                                 |
| ----------- | --------------------------------------- | ---------------------------------------- |
| manifest    | `nodes`, `sources`, `exposures`         | Dictionaries by unique ID                |
| manifest    | `resource_type`, `name`                 | Telling models from tests, naming a test |
| manifest    | `parent_map`                            | The direct parents of every ID           |
| manifest    | `attached_node`                         | The model that a generic test checks     |
| run results | `unique_id`, `status`, `execution_time` | Failed, skipped and slow items           |

`attached_node` is missing from the documentation page, but part of the v12
schema. Tests you write as a SQL file have no such value, so the code falls back
to their parents. If such a test reads several models and fails, all of them are
marked as failed.

## 2. Create the project and trim the files

In a new, empty folder next to your dbt project:

```sh
npm init -y
npm pkg set type=module scripts.dev=vite scripts.build="tsc && vite build"
npm install --save-exact @graphspotlight/react@0.1.0-alpha.5 \
  @graphspotlight/analytics@0.1.0-alpha.5 @graphspotlight/core@0.1.0-alpha.5 \
  @graphspotlight/layouts@0.1.0-alpha.5 @graphspotlight/renderer@0.1.0-alpha.5
npm install react react-dom
npm install -D vite typescript @types/react @types/react-dom
mkdir -p src/data scripts
```

GraphSpotlight is our MIT-licensed graph library. It is in public alpha and its
APIs can change, hence the exact versions. Add these two files:

```html [index.html]
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="icon" href="data:," />
    <title>Data lineage</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

```json [tsconfig.json]
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "jsx": "react-jsx",
    "types": ["vite/client"],
    "resolveJsonModule": true,
    "strict": true,
    "skipLibCheck": true,
    "noEmit": true
  },
  "include": ["src"]
}
```

Do not ship the manifest as it is. It contains your compiled SQL, and for seeds
the absolute path of the project on the machine that ran dbt. The manifest of
our small sample has almost 800 KB. This script copies only the fields from the
table:

```js [scripts/trim-artifacts.mjs]
import { readFileSync, writeFileSync } from 'node:fs'
import process from 'node:process'

const target = process.argv[2] ?? 'target'
function trim(file, change) {
  const input = JSON.parse(readFileSync(`${target}/${file}`, 'utf8'))
  const output = JSON.stringify(change(input), null, 1)
  writeFileSync(`src/data/${file}`, output + '\n')
}
const pick = (resources) => {
  const entries = Object.entries(resources).map(([id, resource]) => {
    const { name, resource_type, attached_node } = resource
    return [id, { name, resource_type, attached_node }]
  })
  return Object.fromEntries(entries)
}

trim('manifest.json', ({ nodes, sources, exposures, parent_map }) => ({
  nodes: pick(nodes),
  sources: pick(sources),
  exposures: pick(exposures),
  parent_map
}))
trim('run_results.json', ({ args, results }) => {
  if (args.which !== 'build')
    throw new Error(`The last command was "dbt ${args.which}". Run dbt build.`)
  return {
    results: results.map(({ unique_id, status, execution_time }) => {
      return { unique_id, status, execution_time }
    })
  }
})
```

```sh
node scripts/trim-artifacts.mjs ../jaffle_shop_duckdb/target
```

You should see two small files in `src/data`. Model and test names are still in
there, so treat the page as internal.

## 3. Turn the manifest into a graph

A graph needs nodes and edges. Every source, seed, model, snapshot and exposure
becomes a node, and every entry in `parent_map` an edge from parent to child.

Tests would add more boxes than the models themselves, 27 of them in the demo.
We leave them out and fold their result into the model they check:

```ts [src/lineage.ts]
import { traverseNeighborhood } from '@graphspotlight/analytics'
import { createGraphStore, type RawGraph } from '@graphspotlight/core'
import { GRAPHORA_NODE_SIZE_ATTRIBUTE } from '@graphspotlight/renderer'

type Resources = Record<
  string,
  { name: string; resource_type: string; attached_node?: string | null }
>
export interface Manifest {
  nodes: Resources
  sources: Resources
  exposures: Resources
  parent_map: Record<string, string[]>
}
export interface RunResults {
  results: { unique_id: string; status: string; execution_time: number }[]
}
export interface Item {
  title: string
  kind: string
  state: '' | 'ok' | 'slow' | 'skipped' | 'failed'
  failedTests: string[]
}
export type Lineage = Required<RawGraph<Item>>

const KINDS = ['source', 'seed', 'model', 'snapshot', 'exposure']
const BAD = ['error', 'fail', 'runtime error', 'partial success']
const SLOW_SECONDS = 2

export function buildLineage(manifest: Manifest, run: RunResults): Lineage {
  const { nodes, sources, exposures, parent_map: parents } = manifest
  const all = Object.entries({ ...nodes, ...sources, ...exposures })
  const results = new Map(run.results.map((r) => [r.unique_id, r]))
  const isBad = (id: string) => BAD.includes(results.get(id)?.status ?? '')
  const badTests = all.filter(
    ([id, { resource_type }]) => resource_type === 'test' && isBad(id)
  )

  const items = new Map<string, Item>()
  for (const [id, { resource_type: kind }] of all) {
    if (!KINDS.includes(kind)) continue
    const failedTests = badTests
      .filter(([testId, { attached_node }]) =>
        attached_node ? attached_node === id : parents[testId]?.includes(id)
      )
      .map(([, test]) => test.name)
    const { status = '', execution_time = 0 } = results.get(id) ?? {}
    let state: Item['state'] = ''
    if (isBad(id) || failedTests.length > 0) state = 'failed'
    else if (status === 'skipped') state = 'skipped'
    else if (status === 'success')
      state = execution_time > SLOW_SECONDS ? 'slow' : 'ok'
    // "model.shop.orders.v2" becomes "orders.v2".
    const title = id.split('.').slice(2).join('.')
    items.set(id, { title, kind, state, failedTests })
  }
```

A model counts as failed if its own run failed or if one of its tests did.
Sources have no run result, and exposures have nothing to run, so they normally
carry no state. Pick a value for `SLOW_SECONDS` that fits your project.

The rest of the function builds the graph. The size attribute reserves room for
a card with two lines of text:

```ts [src/lineage.ts]
  return {
    nodes: [...items].map(([id, data]) => {
      const width = Math.max(150, data.title.length * 8 + 32)
      const size = { width, height: 48 }
      return { id, data, attributes: { [GRAPHORA_NODE_SIZE_ATTRIBUTE]: size } }
    }),
    edges: [...items.keys()].flatMap((target) =>
      (parents[target] ?? [])
        .filter((source) => items.has(source))
        .map((source) => {
          return { id: `${source}->${target}`, source, target, directed: true }
        })
    )
  }
}
```

The question from the beginning is now a walk along the edges.
`traverseNeighborhood` does it. It stops after two steps by default, so we raise
the limits to the size of the graph:

```ts [src/lineage.ts]
/** Everything before ('in') or after ('out') an item, nearest first. */
export function trace(lineage: Lineage, id: string, direction: 'in' | 'out') {
  const snapshot = createGraphStore(lineage).snapshot()
  const { visits } = traverseNeighborhood(snapshot, id, {
    direction,
    maxDepth: snapshot.nodes.length,
    maxNodes: snapshot.nodes.length + 1,
    maxEdgeVisits: snapshot.edges.length
  })
  return visits.slice(1).map((visit) => String(visit.nodeId))
}
```

You can check the result against dbt. In the sample behind the demo,
`dbt ls -s orders+ --exclude-resource-type test` lists `orders` and the same
four items that the page shows as downstream.

## 4. Draw the cards

The library draws a rounded rectangle for each node. We add the name, the kind
and the state. The state appears as a color and as a word, because color alone
is lost on some readers:

```ts [src/cards.ts]
import {
  createAtlasTheme,
  type CanvasNodeVisual
} from '@graphspotlight/renderer'
import type { Item } from './lineage'

const stateColors: Record<Item['state'], string> = {
  '': '#94a3b8',
  ok: '#16a34a',
  slow: '#9333ea',
  skipped: '#d97706',
  failed: '#dc2626'
}

export function createCards(dark: boolean) {
  const { theme, interactionStyles } = createAtlasTheme(dark ? 'dark' : 'light')
  const card: CanvasNodeVisual<Item> = {
    bounds: ({ size: { width, height } }) => ({
      minX: -width / 2,
      minY: -height / 2,
      maxX: width / 2,
      maxY: height / 2
    }),
    // The origin is the center of the card.
    draw(context, { node: { data, size } }) {
      if (!data) return
      const left = 12 - size.width / 2
      context.fillStyle = stateColors[data.state]
      context.fillRect(left, -15, 5, 30)
      context.fillStyle = theme.label.fill
      context.textBaseline = 'middle'
      context.font = '600 14px system-ui, sans-serif'
      context.fillText(data.title, left + 13, -8, size.width - 32)
      context.font = '12px system-ui, sans-serif'
      const line = data.state ? `${data.kind}, ${data.state}` : data.kind
      context.fillText(line, left + 13, 10)
    },
    hitTest: () => true
  }
  return {
    theme: {
      ...theme,
      node: { ...theme.node, shape: 'rounded-rect' as const },
      edge: { ...theme.edge, shape: 'curve-horizontal' as const }
    },
    interactionStyles,
    visuals: { node: () => card }
  }
}
```

`curve-horizontal` lets edges leave on the right and arrive on the left, which
suits a graph that runs in that direction.

## 5. Put it next to your own data

This is the reason to have the view in your own page. With dbt's unique IDs as
the key, any table you already have can join in:

```ts [src/portal-data.ts]
/** What dbt does not know. Load this from your own service. */
export const portalData: Record<string, { owner: string; cost: string }> = {
  'model.jaffle_shop.orders': { owner: 'Shop team', cost: '$40' },
  'model.jaffle_shop.daily_revenue': { owner: 'Finance', cost: '$15' },
  'model.jaffle_shop.channel_attribution': { owner: 'Marketing', cost: '$180' },
  'exposure.jaffle_shop.revenue_dashboard': { owner: 'Finance', cost: '$60' },
  'exposure.jaffle_shop.campaign_report': { owner: 'Marketing', cost: '$20' },
  'exposure.jaffle_shop.churn_model': { owner: 'Data science', cost: '$90' }
}
```

The page keeps one piece of state, the selected ID. Everything else follows from
it:

```tsx [src/App.tsx]
import { useMemo, useRef, useState } from 'react'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { Graph, type GraphRef } from '@graphspotlight/react'
import { createCards } from './cards'
import { trace, type Item, type Lineage } from './lineage'
import { portalData } from './portal-data'

const layout = createHierarchicalLayout<Item>({
  direction: 'LR',
  rankSpacing: 60,
  nodeSpacing: 24
})
const layoutOptions = { measureNodes: { padding: 0 } }
const fit = { padding: 24, extent: 'rendered', maxZoom: 1.2 } as const

type AppProps = { lineage: Lineage; dark: boolean; start?: string }

export function App({ lineage, dark, start = '' }: AppProps) {
  const [selected, setSelected] = useState(start)
  const view = useRef<GraphRef<Item>>(null)
  const cards = useMemo(() => createCards(dark), [dark])
  const { up, down, highlight } = useMemo(() => {
    if (!selected) return { up: [], down: [], highlight: {} }
    const up = trace(lineage, selected, 'in')
    const down = trace(lineage, selected, 'out')
    const highlightedNodeIds = [selected, ...up, ...down]
    const highlightedEdgeIds = lineage.edges
      .filter(
        ({ source, target }) =>
          [selected, ...up].includes(String(target)) ||
          [selected, ...down].includes(String(source))
      )
      .map((edge) => edge.id!)
    return { up, down, highlight: { highlightedNodeIds, highlightedEdgeIds } }
  }, [lineage, selected])

  function select(id: string) {
    setSelected(id)
    // On a phone, or with many models, move close enough to read the card.
    const zoom = view.current?.getViewport()?.zoom ?? 1
    if (!id) view.current?.fitToView(fit)
    else if (zoom < 0.7) view.current?.centerOnNode(id, { zoom: 0.8 })
  }
```

An edge is highlighted if it leads to the selected model or one of its
ancestors, or if it starts at the model or one of its descendants. Checking only
that both ends are highlighted would also mark shortcuts that bypass the
selected model.

The panel beside the graph is ordinary React:

```tsx [src/App.tsx]
  const items = new Map(lineage.nodes.map(({ id, data }) => [id, data]))
  const item = items.get(selected)
  const own = portalData[selected]
  return (
    <div className="lineage">
      <Graph
        ref={view}
        className="graph"
        graph={lineage}
        layout={layout}
        layoutOptions={layoutOptions}
        fitToViewOnLayout={fit}
        {...cards}
        highlight={highlight}
        selection={{ selectedNodeIds: selected ? [selected] : [] }}
        onSelectionChange={({ selectedNodeIds: [id = ''] }) =>
          select(String(id))
        }
        ariaLabel="Data lineage"
      />
      <aside aria-live="polite">
        <h2>{item?.title ?? 'Select a model'}</h2>
        {item?.failedTests.map((test) => (
          <p key={test}>Failed test: {test}</p>
        ))}
        {up
          .filter((id) => items.get(id)?.state === 'failed')
          .map((id) => (
            <p key={id}>Failed upstream: {items.get(id)?.title}</p>
          ))}
        {own && (
          <p>
            Owned by {own.owner}, costs {own.cost} per month
          </p>
        )}
        {item && (
          <h3>
            {up.length} upstream, {down.length} downstream
          </h3>
        )}
        <ul>
          {down.map((id) => (
            <li key={id}>
              {items.get(id)?.title} ({portalData[id]?.owner ?? 'no owner'})
            </li>
          ))}
        </ul>
      </aside>
    </div>
  )
}
```

Two files are left, the entry point and the style:

```tsx [src/main.tsx]
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import manifest from './data/manifest.json'
import runResults from './data/run_results.json'
import { buildLineage } from './lineage'
import './style.css'

const lineage = buildLineage(manifest, runResults)
const dark = matchMedia('(prefers-color-scheme: dark)').matches

createRoot(document.querySelector('#root')!).render(
  <StrictMode>
    <App lineage={lineage} dark={dark} />
  </StrictMode>
)
```

```css [src/style.css]
:root {
  color-scheme: light dark;
  color: light-dark(#0f172a, #f1f5f9);
  background: light-dark(#fafbfe, #101924);
  font:
    15px/1.5 system-ui,
    sans-serif;
}

body {
  margin: 0;
}

.lineage {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 300px;
  height: 100vh;
}

/* The graph needs a height. Without one the canvas stays blank. */
.graph {
  height: 100%;
}

aside {
  box-sizing: border-box;
  padding: 16px;
  overflow: auto;
  overflow-wrap: anywhere;
  border-left: 1px solid light-dark(#cbd5e1, #334155);
}

@media (max-width: 900px) {
  .lineage {
    grid-template: 55vh auto / minmax(0, 1fr);
    height: auto;
  }

  aside {
    border-top: 1px solid light-dark(#cbd5e1, #334155);
    border-left: 0;
  }
}
```

Run `npm run dev` and open the address it prints. You should see your project
from left to right. Click a model: its lineage stays bright, the rest fades, and
the panel shows both counts and the names downstream. In the unchanged sample,
`stg_orders` has 1 upstream and 2 downstream. Nothing there reads from `orders`
yet, which is why we added exposures and models for the demo. Click the background to clear the
selection and see everything again. With the keyboard, press Tab to enter the graph, move with the arrow
keys and select with Enter.

## 6. Read a failed run

In the demo, the export of support tickets contains a priority that our test
does not allow. `dbt build` then skips everything that depends on that model.
Select `customer_health`, and the panel names the reason:

![customer_health is selected. The panel says that stg_support_tickets failed upstream, and the exposure churn_model is skipped too.](/blog/media/dbt-lineage-graph/skipped.webp 'The model customer_health was skipped, and so was the exposure behind it. The failed test belongs to stg_support_tickets.')

The page lists every failed ancestor. If there are several, it does not decide
which one caused the skip. To try this with the plain sample, remove
`'returned'` from the accepted values of `status` in
`models/staging/schema.yml`, run `dbt build` and trim the files again. You should
see `stg_orders` failed, and `orders` and `customers` skipped.

## What this view leaves out

- **Columns.** The manifest describes dependencies between models. A downstream
  model may never read the column you want to change, so take the list as an
  upper limit of what can break inside dbt.
- **Anything dbt does not know.** A dashboard that queries `orders` directly
  shows up only if someone declared it as an exposure.
- **Metrics and semantic models.** An exposure that depends on a metric loses
  that link here. Add `metrics` and `semantic_models` to the script and to
  `KINDS` if you use them.
- **Warnings and unit tests.** A test with the status `warn` does not change the
  card. A failed unit test shows only through the models that dbt skips.

We have not run this against files from dbt 2, and not with a screen reader or
on a physical phone.

## Larger projects

To look at your own project without building anything, open its `manifest.json`
in our [lineage explorer](/react/dbt-lineage/index.html). The file stays in your
browser.

We also tried 1,000 generated models. The graph works, but the first picture is
a tall column in which nobody can read anything. Selecting a model moves close
enough to read the cards, and that helps only if you can find it.

For a project of that size, don't start with everything. Put a search field
first, call `trace` for the model that was chosen, and pass only those nodes and
edges to `Graph`. [Filtered views](/docs/concepts/composable-views.html) do the
same without a new layout. If you want to go further than one model, the
[analytics guide](/docs/guides/analytics.html) covers paths between two nodes
and the most connected ones, and
[custom visuals](/docs/concepts/custom-canvas-visuals.html) explains what else a
card can show.

To keep the page current, run the trim script after your nightly `dbt build` and
rebuild the page, or load both JSON files with `fetch` instead of importing
them.

_Drafted with AI assistance. The code samples and numbers were run before publishing._
