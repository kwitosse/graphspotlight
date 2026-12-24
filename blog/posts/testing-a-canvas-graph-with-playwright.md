---
title: Test a canvas graph with Playwright, without comparing pixels
description: Select nodes by name, click them at their real position, mock the API and check each test by breaking the app. A React and Playwright tutorial.
date: 2026-12-24
topic: Tutorial
cover: /blog/media/testing-a-canvas-graph-with-playwright/cover.webp
coverAlt: A service map with five circles joined by arrows. Payments is red and has a purple ring, and a panel below reads Payments, team Billing, status down.
---

Your app draws a graph on a `<canvas>`, and you want a test that selects "Payments" and checks the details panel. In most canvas graphs `getByText('Payments')` finds nothing, because the name is only pixels. So the graph has no tests, or it has one screenshot of the whole page that fails whenever a font changes.

This tutorial builds a small service map in React and a suite for it: nine Playwright tests and one unit test. They select nodes by name, use the keyboard, click the drawn circles and replace the API. One of them compares pixels, in a square of 24 by 24.

The picture above is the finished page. Its five services are made up.

You need Node.js 22.12 or newer and no accounts. The graph comes from GraphSpotlight, our TypeScript graph library. If you use another one, a table near the end shows which steps still work.

## 1. Build the page

```sh
mkdir canvas-graph-tests && cd canvas-graph-tests
mkdir -p src e2e public/api
npm init -y && npm pkg set type=module
npm install react react-dom
npm install --save-exact @graphspotlight/react@0.1.0-alpha.3 \
  @graphspotlight/layouts@0.1.0-alpha.3 @graphspotlight/renderer@0.1.0-alpha.3
npm install -D vite vitest typescript @types/node @types/react @types/react-dom \
  @playwright/test @axe-core/playwright
npx playwright install chromium
```

Two files hold the setup:

```json [tsconfig.json]
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "jsx": "react-jsx",
    "types": ["vite/client", "node"],
    "strict": true,
    "skipLibCheck": true,
    "noEmit": true
  },
  "include": ["src", "e2e", "playwright.config.ts"]
}
```

```html [index.html]
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="icon" href="data:," />
    <title>Service map</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/App.tsx"></script>
  </body>
</html>
```

This file stands in for your API:

```json [public/api/services.json]
{
  "services": [
    { "id": "svc-1", "name": "Web shop", "team": "Shop", "status": "ok" },
    { "id": "svc-2", "name": "Gateway", "team": "Platform", "status": "ok" },
    { "id": "svc-3", "name": "Orders", "team": "Shop", "status": "ok" },
    { "id": "svc-4", "name": "Payments", "team": "Billing", "status": "down" },
    { "id": "svc-5", "name": "Invoices", "team": "Billing", "status": "ok" }
  ],
  "calls": [
    { "from": "svc-1", "to": "svc-2" },
    { "from": "svc-2", "to": "svc-3" },
    { "from": "svc-3", "to": "svc-4" },
    { "from": "svc-3", "to": "svc-5" }
  ]
}
```

The next file turns the API's answer into nodes and edges. To use your own data later, translate your API's answer into these two interfaces first. The page and the tests can then stay as they are, apart from the names in them.

```ts [src/graph.ts]
import type { RawGraph } from '@graphspotlight/react'

export interface Service {
  id: string
  name: string
  team: string
  status: 'ok' | 'down'
}
export interface ServiceData {
  services: Service[]
  calls: { from: string; to: string }[]
}

export function toGraph({ services, calls }: ServiceData): RawGraph<Service> {
  const known = new Set(services.map((service) => service.id))
  return {
    nodes: services.map((service) => ({
      id: service.id,
      label: service.name,
      data: service
    })),
    edges: calls
      .filter(({ from, to }) => known.has(from) && known.has(to))
      .map(({ from, to }) => ({
        id: `${from}-${to}`,
        source: from,
        target: to,
        directed: true
      }))
  }
}
```

The page loads the data, filters it by team, and shows the selected service:

```tsx [src/App.tsx]
import { StrictMode, useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import {
  Graph,
  type GraphStyleRules,
  type GraphViewFilter
} from '@graphspotlight/react'
import { toGraph, type Service, type ServiceData } from './graph'
import { exposeNodePoints } from './test-access'
import './style.css'

const layout = createHierarchicalLayout({ direction: 'LR', nodeSpacing: 130 })
const fit = { padding: 40, extent: 'rendered', maxZoom: 1.5 } as const
const styleRules: GraphStyleRules<Service> = {
  nodes: [
    {
      id: 'down',
      appearance: ({ data }) =>
        data?.status === 'down' ? { node: { fill: '#c81e1e' } } : null
    }
  ]
}

function App() {
  const [data, setData] = useState<ServiceData>()
  const [failed, setFailed] = useState(false)
  const [loads, setLoads] = useState(0)
  const [team, setTeam] = useState('')
  const [selectedId, setSelectedId] = useState<unknown>()

  useEffect(() => {
    const request = new AbortController()
    fetch('/api/services.json', { signal: request.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return response.json() as Promise<ServiceData>
      })
      .then((next) => {
        setData(next)
        setFailed(false)
      })
      .catch(() => {
        if (!request.signal.aborted) setFailed(true)
      })
    return () => request.abort()
  }, [loads])

  const graph = useMemo(() => data && toGraph(data), [data])
  const viewFilters = useMemo<GraphViewFilter<Service>[]>(
    () => [
      {
        id: 'team',
        kind: 'node-filter',
        predicate: (node) => !team || node.data?.team === team
      }
    ],
    [team]
  )
  const teams = new Set(data?.services.map((service) => service.team))
  const selected = data?.services.find(({ id }) => id === selectedId)

  return (
    <main>
      <h1>Service map</h1>
      <label>
        Team{' '}
        <select value={team} onChange={(event) => setTeam(event.target.value)}>
          <option value="">All teams</option>
          {[...teams].map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>{' '}
      <button onClick={() => setLoads(loads + 1)}>Refresh</button>
      {failed && <p role="alert">The services could not be loaded.</p>}
      {graph?.nodes.length === 0 && <p>No services yet.</p>}
      {graph && graph.nodes.length > 0 && (
        <Graph
          className="graph"
          graph={graph}
          graphUpdatePolicy="preserve"
          layout={layout}
          fitToViewOnLayout={fit}
          styleRules={styleRules}
          viewFilters={viewFilters}
          ariaLabel="Services and their calls"
          onReady={import.meta.env.DEV ? exposeNodePoints : undefined}
          onSelectionChange={({ selectedNodeIds }) =>
            setSelectedId(selectedNodeIds.at(-1))
          }
        />
      )}
      <section aria-label="Details">
        {selected
          ? `${selected.name}: team ${selected.team}, status ${selected.status}`
          : 'Select a service.'}
      </section>
    </main>
  )
}

createRoot(document.querySelector('#root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
```

The effect cancels its request when it ends. Without that, a slow old answer could replace a newer one, on the page and in the tests.

The graph needs a height, or it stays blank:

```css [src/style.css]
.graph {
  height: 340px;
  margin: 1rem 0;
  border: 1px solid #ccd3e0;
  border-radius: 8px;
}
```

`App.tsx` also imports a small helper that only the tests use. Step 4 explains it.

```ts [src/test-access.ts]
import type { GraphRef } from '@graphspotlight/react'
import { worldToScreen } from '@graphspotlight/renderer'

declare global {
  interface Window {
    /** Position in the graph element, or null while there is none to click. */
    nodePoint?: (id: string) => { x: number; y: number } | null
  }
}

export function exposeNodePoints<N, E>(view: GraphRef<N, E>) {
  const engine = view.getEngine()
  if (!engine) return
  let arranged = false
  engine.onLifecycle('layout:started', () => (arranged = false))
  engine.onLifecycle('layout:completed', () => (arranged = true))

  window.nodePoint = (id) => {
    const node = engine.viewSnapshot().nodes.find((item) => item.id === id)
    if (!arranged || !node?.position) return null
    return worldToScreen(engine.getViewport(), node.position)
  }
}
```

Run `npx tsc` to check the types, then `npx vite`, and open `http://localhost:5173`. You should see five circles, with Payments in red. Click one and its team and status appear below. Stop the server with Ctrl+C.

## 2. Test the data without a browser

Many graph bugs are data bugs. A call to a deleted service is a typical one: GraphSpotlight throws an error when an edge points to a missing node, so `toGraph` leaves such calls out. That is a plain function and needs no browser:

```ts [src/graph.test.ts]
import { expect, it } from 'vitest'
import { toGraph } from './graph'

it('leaves out calls to a service that is not in the list', () => {
  const graph = toGraph({
    services: [
      { id: 'a', name: 'Orders', team: 'Shop', status: 'ok' },
      { id: 'b', name: 'Payments', team: 'Billing', status: 'down' }
    ],
    calls: [
      { from: 'a', to: 'b' },
      { from: 'a', to: 'deleted' }
    ]
  })
  expect(graph.nodes.map((node) => node.label)).toEqual(['Orders', 'Payments'])
  expect(graph.edges).toMatchObject([{ source: 'a', target: 'b' }])
  expect(graph.edges).toHaveLength(1)
})
```

Run `npx vitest run src`. You should see one passed test. The folder name matters, because Vitest would otherwise also pick up the Playwright file.

## 3. Select a node by its name

Playwright starts the development server itself:

```ts [playwright.config.ts]
import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  use: { baseURL: 'http://localhost:5199' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npx vite --port 5199 --strictPort --bypass-lock',
    url: 'http://localhost:5199',
    reuseExistingServer: !process.env.CI
  }
})
```

The server gets its own port. With Vite's default port, `reuseExistingServer` could silently test another project that happens to run there. `--bypass-lock` lets it start while your own `npx vite` is open, which Vite 8.4 otherwise refuses for the same folder.

A canvas has no elements for its nodes. GraphSpotlight therefore keeps a visually hidden list of all nodes and edges next to it, meant for keyboards and screen readers. Our post on [canvas graphs and the keyboard](/blog/making-a-canvas-graph-work-with-the-keyboard/) shows how it works and how to build one yourself. For a test, it means that `getByRole` works again.

The test file starts with its own small data set, a function that answers the API request with it, and names for the parts of the page:

```ts [e2e/service-map.spec.ts]
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import type { Service, ServiceData } from '../src/graph'

const service = (id: string, name: string, team: string): Service => ({
  id,
  name,
  team,
  status: name === 'Payments' ? 'down' : 'ok'
})
const shop: ServiceData = {
  services: [
    service('s1', 'Gateway', 'Platform'),
    service('s2', 'Orders', 'Shop'),
    service('s3', 'Payments', 'Billing')
  ],
  calls: [
    { from: 's1', to: 's2' },
    { from: 's2', to: 's3' }
  ]
}

const serve = (page: Page, json: ServiceData) =>
  page.route('**/api/services.json', (route) => route.fulfill({ json }))
const item = (page: Page, name: string) =>
  page.getByRole('option', { name, exact: true })
const details = (page: Page) => page.getByRole('region', { name: 'Details' })
const graph = (page: Page) =>
  page.getByRole('group', { name: 'Services and their calls' })
```

Then come the first two tests, with the setup that all of them share:

```ts [e2e/service-map.spec.ts]
test.beforeEach(async ({ page }) => {
  await serve(page, shop)
  await page.goto('/')
})

test('an item of the hidden list opens the details', async ({ page }) => {
  await item(page, 'Payments').dispatchEvent('click')
  await expect(details(page)).toContainText(
    'Payments: team Billing, status down'
  )
})

test('the keyboard reaches a node and selects it', async ({ page }) => {
  await expect(item(page, 'Orders')).toBeAttached()
  await page.getByRole('button', { name: 'Refresh' }).focus()
  await page.keyboard.press('Tab')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Space')
  await expect(details(page)).toContainText('Orders: team Shop, status ok')
})
```

`dispatchEvent` replaces `click()` in the first test on purpose. The list is clipped to one pixel and takes no pointer input, so a normal Playwright click would wait until it times out. The list does handle click events, because assistive technology can send them.

The keyboard test uses real key presses. It starts at the Refresh button, so it also fails if the graph drops out of the Tab order.

Run `npx playwright test`. You should see two passed tests.

## 4. Click the drawn node

Neither test touched the canvas with the mouse. If a loading overlay stays on top of it, both still pass while your users can't click anything. So one test should click the circle itself, and for that it needs a position.

That is the job of `src/test-access.ts`. It combines three public parts of the library:

- `viewSnapshot()` on the engine lists the visible nodes with their positions in the graph.
- `worldToScreen()` from `@graphspotlight/renderer` turns such a position into pixels inside the graph element, for the current pan and zoom.
- `layout:started` and `layout:completed` tell when positions are about to change and when they are final. The camera has been fitted by then too.

While there is nothing to click, `nodePoint` returns `null`. The test waits until it returns a point, so it needs no sleep:

```ts [e2e/service-map.spec.ts]
/** Waits for the layout, then returns the node's place in the graph element. */
async function pointOf(page: Page, id: string) {
  const point = await page.waitForFunction((id) => window.nodePoint?.(id), id)
  return (await point.jsonValue())!
}
```

```ts [e2e/service-map.spec.ts]
test('a click on a drawn node opens the details', async ({ page }) => {
  await graph(page).click({ position: await pointOf(page, 's2') })
  await expect(details(page)).toContainText('Orders: team Shop, status ok')
})
```

`click({ position })` counts from the corner of the element. Playwright scrolls it into view and refuses to click if something covers that spot.

The helper is the one change to the app made for the tests. `import.meta.env.DEV` keeps it away from users: we searched the production build for `nodePoint` and found nothing. Add these two parts to the test file and run it again. You should see three passed tests.

## 5. Filter, and replace the API

The filter test asks the list what is left:

```ts [e2e/service-map.spec.ts]
test('the team filter hides the other services', async ({ page }) => {
  await expect(item(page, 'Gateway')).toBeAttached()
  await page.getByLabel('Team').selectOption('Billing')
  await expect(item(page, 'Gateway')).not.toBeAttached()
  await expect(item(page, 'Payments')).toBeAttached()
})
```

![The page with the team Billing chosen. Only Invoices and Payments are left, in the places they had before.](/blog/media/testing-a-canvas-graph-with-playwright/filtered.webp 'The filter hides services and leaves the others where they are.')

The next two tests answer the request differently. A route added later wins over an earlier one, so each test overrides the shared setup and reloads:

```ts [e2e/service-map.spec.ts]
test('an empty answer is not a blank page', async ({ page }) => {
  await serve(page, { services: [], calls: [] })
  await page.reload()
  await expect(page.getByText('No services yet.')).toBeVisible()
})

test('a failed request is reported', async ({ page }) => {
  await page.route('**/api/services.json', (route) =>
    route.fulfill({ status: 500, json: { message: 'Database is down' } })
  )
  await page.reload()
  await expect(page.getByRole('alert')).toHaveText(/could not be loaded/)
})
```

Don't write a mock that counts requests, such as "the second answer is the new one". React's `StrictMode` runs effects twice during development, so the second request can belong to the first page load. Swap the route just before the click instead:

```ts [e2e/service-map.spec.ts]
test('new data adds a service and moves nothing', async ({ page }) => {
  const before = await pointOf(page, 's3')
  await serve(page, {
    services: [...shop.services, service('s4', 'Invoices', 'Billing')],
    calls: [...shop.calls, { from: 's2', to: 's4' }]
  })
  await page.getByRole('button', { name: 'Refresh' }).click()
  await expect(item(page, 'Invoices')).toBeAttached()
  expect(await pointOf(page, 's3')).toEqual(before)
})
```

The last line checks something a list can't tell you: Payments stays where it was when a new service appears next to it. You should now see seven passed tests.

## 6. Run axe, and know what it misses

```ts [e2e/service-map.spec.ts]
test('axe finds no problems', async ({ page }) => {
  await expect(item(page, 'Orders')).toBeAttached()
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations).toEqual([])
})
```

This catches mistakes in the page, such as a menu without a label. It knows nothing about the drawing. We gave every item in the graph the name "Item", which makes the list useless, and axe still reported no problems. It also doesn't judge colors inside the canvas. The names are covered by the tests in step 3. How the page sounds in a screen reader is covered by none of them.

## 7. Compare one small square

So far nobody has checked that Payments is red. That exists only as pixels, so here a screenshot is the right tool, cut down to the inside of one circle:

```ts [e2e/service-map.spec.ts]
test('a service that is down is drawn in red', async ({ page }) => {
  const { x, y } = await pointOf(page, 's3')
  const box = (await graph(page).boundingBox())!
  await expect(page).toHaveScreenshot('down.png', {
    clip: { x: box.x + x - 12, y: box.y + y - 12, width: 24, height: 24 }
  })
})
```

The first run fails and saves `down-chromium-linux.png`, or the name for your system. Open that picture, check that it is red, and commit it. You should see nine passed tests on the second run.

The square contains no text and no edge of a circle, so fonts and small layout changes don't matter. Playwright still keeps one picture per operating system, so create the one for your CI on the same system as the CI. Such a test is worth it for a color or shape that carries meaning, and for drawing code you wrote yourself. For everything else, ask the list or the page.

## 8. Break the app on purpose

A test that has never failed proves little. We made each of these changes, ran everything, and reverted it:

| Change in the app                           | What failed                     |
| ------------------------------------------- | ------------------------------- |
| Details look up the service by name, not ID | List, keyboard and canvas click |
| `onNodeClick` replaces `onSelectionChange`  | List and keyboard               |
| A global shortcut swallows the arrow keys   | Keyboard                        |
| An invisible overlay covers the graph       | Canvas click                    |
| `viewFilters` is not passed on              | Filter                          |
| The "No services yet." line is gone         | Empty answer                    |
| `response.ok` is not checked                | Failed request                  |
| Refresh does nothing                        | New data                        |
| `graphUpdatePolicy="preserve"` is gone      | New data                        |
| The team menu loses its label               | Filter and axe                  |
| The rule for red never matches              | Screenshot                      |
| `toGraph` keeps calls to unknown services   | Unit test                       |

![Playwright's report with nine tests. The list and keyboard tests failed, and the other seven passed.](/blog/media/testing-a-canvas-graph-with-playwright/report.webp 'The second change in the table. The mouse still works, so a suite that only clicks the canvas would have passed.')

This was useful for us too. Our first version of the "moves nothing" test compared Orders, in the middle of the map. We removed `preserve`, the whole graph was arranged again, and the test passed, because Orders ended up in the same place. Payments has to make room for the new service, so the test now compares Payments.

To look for flaky tests, repeat the suite:

```sh
npx playwright test --repeat-each=10
```

We ran this in Chromium on Linux: 90 of 90 passed. With `--fully-parallel --workers=3` and six repeats, 54 of 54 did.

## What carries over to other libraries

| Technique                          | Works with                                                                    |
| ---------------------------------- | ----------------------------------------------------------------------------- |
| Unit test for the data function    | Anything                                                                      |
| Replace the API with `page.route`  | Anything                                                                      |
| axe on the page around the drawing | Anything                                                                      |
| Click at a position from the app   | Any library that can convert data to pixels and tell you when it has finished |
| Screenshot of a small square       | Any library, with the same condition                                          |
| Select by role and name            | GraphSpotlight's item list, or a list you build yourself                      |
| Keyboard path                      | A graph with keyboard access; the keys differ                                 |

## Limits

We ran the suite in Chromium only, not in Firefox or WebKit. It tests the development build, because the helper exists only there.

Keep the data in browser tests small. The hidden list holds at most 100 rows in the page at a time, so `getByRole` can't find every item of a graph with thousands. A canvas click also needs the node inside the visible part. For a large graph, call `centerOnNode` in the app first, or test your search field.

GraphSpotlight is a public alpha under the MIT license, and its APIs can still change, so pin the version as above. Next, you could test [moving a node with the keyboard](/docs/concepts/accessibility-and-input.html), or read what else the [engine reports](/docs/concepts/engine-lifecycle.html) about layouts and rendering.

_Drafted with AI assistance. The code samples and numbers were run before publishing._
