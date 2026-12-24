---
title: Build a live status graph with server-sent events
description: Show what your services are doing right now, without jumping nodes, a render per event, or old data that looks current after a lost connection.
date: 2026-12-24
topic: Tutorial
cover: /blog/media/live-status-graph/cover.webp
coverAlt: A live service map. Search and Inventory are red squares labeled down, Catalog is an amber diamond labeled slow, and the other services are green circles. The text below names the services in trouble and shows details for the selected one, Payments.
---

You have a drawing of which service calls which, and a separate list of what is failing. When Payments goes down, you match the two in your head. A graph that shows the current status saves that step, as long as it doesn't jump, flicker, or keep showing old data after the connection has died.

This tutorial builds such a page with a small Node server and server-sent events. The same method works for jobs or devices. Here is the result:

```demo
{ "src": "/blog/demos/live-status-graph/index.html", "title": "A simulated live status graph. Send a burst of changes, or cut the connection.", "height": 560, "phoneHeight": 640 }
```

The demo runs the client code from this post against a simulated event source inside the page. It contacts no server. The services and their failures are made up, here and in the tutorial.

You need Node 22.18 or newer, which can run TypeScript files directly. You don't need an account anywhere.

## Do you need a stream?

If your data changes every minute or so and a delay of 10 or 30 seconds is fine, poll. Fetch the full state on a timer and pass it to the graph component from step 5. There is no replay log and no reconnect logic, and a failed request tells you that your data is old. A stream pays off when people act on changes within seconds, or when the full state is too large to send again and again.

Server-sent events are plain HTTP and go one way, from server to browser. A status page needs no more than that.

## 1. Set up the project

Create an empty folder with these four files:

```json [package.json]
{
  "name": "live-status-graph",
  "private": true,
  "version": "0.0.0",
  "type": "module",
  "engines": {
    "node": ">=22.18"
  },
  "scripts": {
    "server": "node server.ts",
    "dev": "vite",
    "typecheck": "tsc",
    "build": "tsc && vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "@graphspotlight/layouts": "0.1.0-alpha.2",
    "@graphspotlight/react": "0.1.0-alpha.2",
    "@graphspotlight/renderer": "0.1.0-alpha.2",
    "react": "^19.3.1",
    "react-dom": "^19.3.0"
  },
  "devDependencies": {
    "@types/node": "^22.0.0",
    "@types/react": "^19.3.4",
    "@types/react-dom": "^19.3.0",
    "typescript": "^7.1.2",
    "vite": "^8.4.6"
  }
}
```

```json [tsconfig.json]
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "jsx": "react-jsx",
    "types": ["node", "vite/client"],
    "strict": true,
    "allowImportingTsExtensions": true,
    "erasableSyntaxOnly": true,
    "verbatimModuleSyntax": true,
    "skipLibCheck": true,
    "noEmit": true
  },
  "include": ["src", "server.ts", "vite.config.ts"]
}
```

```ts [vite.config.ts]
import { defineConfig } from 'vite'

export default defineConfig({
  server: { proxy: { '/events': 'http://127.0.0.1:4000' } }
})
```

```html [index.html]
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <link rel="icon" href="data:," />
    <title>Live service status</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

The proxy lets the page and the server share one address, so you need no CORS headers. Run `npm install`. You should see it finish without errors.

## 2. Describe the state and its changes

Create a `src` folder. The first file is used by the server and by the page:

```ts [src/feed.ts]
export interface Service {
  id: string
  status: 'ok' | 'slow' | 'down'
  since: string
}
export type Call = [from: string, to: string]
export interface State {
  services: Service[]
  calls: Call[]
}
/** `set` adds a service or replaces it. `calls` belong to an added one. */
export type Change = { set: Service; calls?: Call[] } | { remove: string }

export function apply({ services, calls }: State, change: Change): State {
  if ('remove' in change)
    return {
      services: services.filter(({ id }) => id !== change.remove),
      calls: calls.filter((call) => !call.includes(change.remove))
    }
  const { set, calls: added = [] } = change
  return services.some(({ id }) => id === set.id)
    ? {
        services: services.map((old) => (old.id === set.id ? set : old)),
        calls
      }
    : { services: [...services, set], calls: [...calls, ...added] }
}
```

A change carries the whole service record. That makes it harmless to apply twice, and a missed field can't leave half a record behind. Because both sides call the same `apply`, they can't disagree about what a change means. If your server is written in another language, this is the part to write twice and test well.

## 3. Keep a log for people who drop out

Browsers reconnect an event stream by themselves. They also send the ID of the last event they received, in a header called `Last-Event-ID`. The server has to make use of it. Add this to the same file:

```ts [src/feed.ts]
export type Send = (event: string, data: unknown, id?: string) => void

export function createFeed(state: State) {
  const run = Date.now().toString(36) // Different after every restart.
  const log: Change[] = []
  const clients = new Set<Send>()
  let count = 0

  return {
    state: () => state,
    publish(change: Change) {
      state = apply(state, change)
      count += 1
      log.push(change)
      if (log.length > 1000) log.shift()
      for (const send of clients) send('change', change, `${run}-${count}`)
    },
    /** Sends what the client has missed, then every new change. */
    subscribe(lastId: string, send: Send) {
      const [lastRun, lastCount] = lastId.split('-')
      const missed = count - Number(lastCount)
      if (lastRun === run && missed <= log.length)
        for (let left = missed; left > 0; left--)
          send('change', log.at(-left), `${run}-${count - left + 1}`)
      else send('snapshot', state, `${run}-${count}`)
      send('ping', null)
      clients.add(send)
      return () => clients.delete(send)
    }
  }
}
```

`subscribe` decides between two cases. If the ID is from this run of the server and the log still reaches back far enough, the client gets exactly the changes it missed. Otherwise it gets a snapshot, which replaces everything.

The `run` part matters. After a restart the counter starts again at zero, and without it, ID 40 from yesterday would look like ID 40 from today. Sending the snapshot through the stream also closes a gap: if you fetch it with a separate request, changes can slip in between the two.

Now the sample data, with a function that invents changes:

```ts [src/sample.ts]
import type { Call, Change, State } from './feed'

const calls: Call[] = [
  ['Web', 'Gateway'],
  ['Mobile', 'Gateway'],
  ['Gateway', 'Auth'],
  ['Gateway', 'Orders'],
  ['Gateway', 'Catalog'],
  ['Orders', 'Payments'],
  ['Orders', 'Inventory'],
  ['Catalog', 'Search']
]
const since = new Date().toISOString()
const ids = [...new Set(calls.flat())]
export const sample: State = {
  services: ids.map((id) => ({ id, status: 'ok', since })),
  calls
}

const pick = <T>(items: T[]) => items[Math.floor(Math.random() * items.length)]!

/** Mostly a new status. Now and then the Tags service comes or goes. */
export function randomChange({ services }: State): Change {
  const since = new Date().toISOString()
  if (Math.random() < 0.15)
    return services.some(({ id }) => id === 'Tags')
      ? { remove: 'Tags' }
      : {
          set: { id: 'Tags', status: 'ok', since },
          calls: [['Catalog', 'Tags']]
        }
  const troubled = services.filter(({ status }) => status !== 'ok')
  const { id, status } = pick(troubled.length > 2 ? troubled : services)
  const next = status === 'ok' ? pick(['slow' as const, 'down' as const]) : 'ok'
  return { set: { id, status: next, since } }
}
```

And the server, next to `package.json`:

```ts [server.ts]
import { createServer } from 'node:http'
import { createFeed } from './src/feed.ts'
import type { Send } from './src/feed.ts'
import { randomChange, sample } from './src/sample.ts'

const feed = createFeed(sample)
const change = () => feed.publish(randomChange(feed.state()))
setInterval(change, 2000)

createServer((request, response) => {
  const url = new URL(request.url ?? '/', 'http://localhost')
  if (url.pathname === '/events') {
    const send: Send = (event, data, id) => {
      if (id) response.write(`id: ${id}\n`)
      response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
    }
    response.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache'
    })
    const lastId =
      request.headers['last-event-id'] ?? url.searchParams.get('after') ?? ''
    const unsubscribe = feed.subscribe(String(lastId), send)
    const ping = setInterval(() => send('ping', null), 2000)
    response.on('close', () => {
      clearInterval(ping)
      unsubscribe()
    })
  } else if (url.pathname === '/state') {
    response.end(JSON.stringify(feed.state()))
  } else if (url.pathname === '/burst' && request.method === 'POST') {
    for (let i = 0; i < 200; i++) setTimeout(change, i * 5)
    response.end('200 changes in one second\n')
  } else {
    response.writeHead(404).end()
  }
}).listen(4000, '127.0.0.1')
```

Start it with `npm run server`. In a second terminal, run `curl -N http://127.0.0.1:4000/events`. You should see a `snapshot` event, then a `ping` and a `change` every two seconds. Stop curl, but leave the server running.

To use your own data, replace `sample` with your services and calls, remove `randomChange` and the timer that calls it, and call `feed.publish` wherever your health checks or job runner report something.

## 4. Receive, batch, reconnect

```ts [src/live.ts]
import { apply } from './feed'
import type { Change, State } from './feed'

export interface Live {
  state: State
  /** Set while the connection is lost: when the server was last heard. */
  dataFrom?: Date
}
/** The part of EventSource that we use. */
export interface Stream {
  readyState: number
  addEventListener(
    type: string,
    listener: (event: MessageEvent<string>) => void
  ): void
  close(): void
}
export type OpenStream = (lastId: string) => Stream

const CLOSED = 2 // EventSource.CLOSED
const DRAW_EVERY_MS = 250
const CHECK_EVERY_MS = 2000
const SILENCE_MS = 5000 // The server sends a ping every 2 seconds.

export function connect(open: OpenStream, show: (live: Live) => void) {
  let state: State | undefined
  let lost = false
  let lastId = ''
  let lastHeard = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  function draw() {
    timer = undefined
    if (state) show({ state, dataFrom: lost ? new Date(lastHeard) : undefined })
  }
  function update(nextState: State | undefined, nextLost: boolean) {
    if (nextState === state && nextLost === lost) return
    state = nextState
    lost = nextLost
    timer ??= setTimeout(draw, DRAW_EVERY_MS)
  }
  function start() {
    const stream = open(lastId)
    const on = (type: string, next: (data: string) => State | undefined) =>
      stream.addEventListener(type, (event) => {
        lastHeard = Date.now()
        lastId = event.lastEventId || lastId
        update(next(event.data), false)
      })
    on('snapshot', (data) => JSON.parse(data) as State)
    on('change', (data) => state && apply(state, JSON.parse(data) as Change))
    on('ping', () => state)
    stream.addEventListener('error', () => update(state, true))
    return { stream, openedAt: Date.now() }
  }

  let current = start()
  const check = setInterval(() => {
    const { stream, openedAt } = current
    const silent = Date.now() - Math.max(lastHeard, openedAt) > SILENCE_MS
    if (!silent && stream.readyState !== CLOSED) return
    update(state, true)
    stream.close()
    current = start()
  }, CHECK_EVERY_MS)

  return () => {
    clearInterval(check)
    clearTimeout(timer)
    current.stream.close()
  }
}
```

Three decisions are in here.

**Apply every change, draw rarely.** Each event updates `state` at once. The first one starts a 250 ms timer, and everything that arrives before it fires ends up in the same drawing.

**Let the browser reconnect, and step in when it gives up.** After a dropped connection, `EventSource` retries and sends `Last-Event-ID`. If a proxy answers with an error such as 502 while the server restarts, it stops for good and `readyState` becomes `CLOSED`. We then open a new one. A new `EventSource` can't set headers, so the last ID goes into the URL, and the server accepts both.

**Don't trust silence.** A dead connection does not always cause an `error` event. When we killed the server during testing, Vite's proxy kept the browser's connection open and the page went on saying "Live". That is what the pings are for: after 5 seconds without one, the page says that the connection is lost and tries again.

## 5. Draw it

```tsx [src/StatusMap.tsx]
import { useEffect, useMemo, useState } from 'react'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import type { GraphStyleRules, RawGraph } from '@graphspotlight/react'
import { createAtlasTheme } from '@graphspotlight/renderer'
import type { Service, State } from './feed'
import { connect } from './live'
import type { Live, OpenStream } from './live'

const layout = createHierarchicalLayout({
  direction: 'LR',
  rankSpacing: 120,
  nodeSpacing: 110
})
const fit = { padding: 28, extent: 'rendered' } as const
const looks = {
  ok: { shape: 'circle', fill: '#2f9e6e', stroke: '#1d6b4a' },
  slow: { shape: 'diamond', fill: '#f2b134', stroke: '#8a5a00', radius: 21 },
  down: { shape: 'square', fill: '#d6453d', stroke: '#8c1d18', radius: 21 }
} as const
const styleRules: GraphStyleRules<Service> = {
  nodes: [
    {
      id: 'status',
      appearance: ({ data }) => data && { node: looks[data.status] }
    }
  ]
}

function toGraph({ services, calls }: State): RawGraph<Service> {
  const known = new Set(services.map(({ id }) => id))
  const edges = calls
    .filter((call) => call.every((id) => known.has(id)))
    .map(([source, target]) => ({ id: `${source}>${target}`, source, target }))
  return {
    nodes: services.map(({ id, status, since }) => ({
      id,
      label: id + (status === 'ok' ? '' : `\n${status}`),
      data: { id, status, since }
    })),
    // The Map keeps one edge if the same call is listed twice.
    edges: [...new Map(edges.map((edge) => [edge.id, edge])).values()]
  }
}

const time = (date: string | Date) => new Date(date).toLocaleTimeString()

export function StatusMap(props: { open: OpenStream; mode: 'light' | 'dark' }) {
  const { open, mode } = props
  const [live, setLive] = useState<Live>()
  const [selectedId, setSelectedId] = useState<string>()
  useEffect(() => connect(open, setLive), [open])

  const state = live?.state
  const graph = useMemo(() => state && toGraph(state), [state])
  const atlas = useMemo(() => createAtlasTheme(mode), [mode])
  if (!live || !graph) return <p>Waiting for the server…</p>

  const { services } = live.state
  const troubled = services
    .filter(({ status }) => status !== 'ok')
    .map(({ id, status }) => `${id} ${status}`)
  const selected = services.find(({ id }) => id === selectedId)
  let details = 'Select a service to see its details.'
  if (selected)
    details = `${selected.id}: ${selected.status} since ${time(selected.since)}`
  else if (selectedId) details = `${selectedId} is no longer in the data.`

  return (
    <section className="status-map" data-lost={live.dataFrom !== undefined}>
      <p className="connection" role="status">
        {live.dataFrom
          ? `Connection lost. Data from ${time(live.dataFrom)}.`
          : 'Live'}
      </p>
      <Graph
        className="graph"
        graph={graph}
        graphUpdatePolicy="preserve"
        layout={layout}
        fitToViewOnLayout={fit}
        theme={atlas.theme}
        interactionStyles={atlas.interactionStyles}
        styleRules={styleRules}
        ariaLabel="Service status"
        onSelectionChange={({ selectedNodeIds: [id] }) =>
          setSelectedId(id?.toString())
        }
      />
      <p>In trouble: {troubled.join(', ') || 'none'}</p>
      <p>{details}</p>
    </section>
  )
}
```

- **Status is more than color.** Slow is a diamond and down is a square, and the label says so too. Labels that would overlap are left out on small screens, so the line below the graph names every service in trouble.
- **Bad data doesn't blank the page.** A call to a service that isn't in the list, or the same call listed twice, would make the graph throw an error. `toGraph` leaves both out.
- **Positions stay put.** `graphUpdatePolicy="preserve"` keeps nodes, selection and camera in place and puts a new node next to its neighbor. What this costs, and when to rearrange anyway, is in [How to add nodes without moving everything else](/blog/adding-nodes-without-moving-the-graph/).
- **Details come from the latest data.** We store only the selected ID. The text below the graph changes with the service, and says so when the service is gone.
- **The page is calm.** Nothing blinks or slides, so there is no motion to switch off for people who set `prefers-reduced-motion`. If you add an animation, check that setting first. Only the connection line has `role="status"`, so a screen reader announces a lost connection and not every change. The graph also contains a hidden list of its nodes and connections that works with the arrow keys.

Two files are left:

```tsx [src/main.tsx]
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { StatusMap } from './StatusMap'
import './style.css'

const open = (lastId: string) =>
  new EventSource(`/events?after=${encodeURIComponent(lastId)}`)
const dark = matchMedia('(prefers-color-scheme: dark)').matches

createRoot(document.querySelector('#root')!).render(
  <StrictMode>
    <StatusMap open={open} mode={dark ? 'dark' : 'light'} />
  </StrictMode>
)
```

```css [src/style.css]
:root {
  color-scheme: light dark;
  font-family: system-ui, sans-serif;
}
body {
  margin: 16px;
}
.graph {
  height: 420px;
  border: 2px solid #8886;
  border-radius: 8px;
}
.connection::before {
  content: '● ';
}
[data-lost='true'] .connection::before {
  content: '⚠ ';
}
[data-lost='true'] .graph {
  border: 2px dashed;
}
```

Run `npm run dev` and open the address it prints. You should see nine services, a change every two seconds, and now and then a tenth service called Tags. Select Payments and wait for its status to change: the selection stays and the text follows.

## 6. Break it

**Kill the server.** Press Ctrl+C in its terminal. Within about seven seconds you should see this:

![The same graph inside a dashed border, with a warning sign and the text: Connection lost. Data from 11:35:16 AM.](/blog/media/live-status-graph/connection-lost.webp 'The last known state stays readable, and the page says how old it is.')

Start the server again. The page goes back to "Live" and matches the output of `curl http://127.0.0.1:4000/state`, apart from changes made in between.

**Send a burst.** To count renders, add this as the first line inside `StatusMap`:

```tsx
console.count('page render')
```

And this to `<Graph>`, to count how often the canvas is drawn:

```tsx
onReady={(view) =>
  view
    .getEngine()
    ?.onLifecycle('render:after', () => console.count('graph drawn'))
}
```

Build and preview the page with `npm run build && npm run preview`, because React's strict mode renders everything twice during development. Then send 200 changes within a second:

```sh
curl -X POST http://127.0.0.1:4000/burst
```

In our runs, 200 changes caused 4 or 5 page renders and the same number of drawings.

We automated these checks in Chromium. We cut the network during one burst and killed the server during another. Each time, the services, statuses and connections on the page matched the server's afterwards, and the event IDs had no gaps and no repeats. While Tags came and went, none of the other nodes moved.

## Limits

- The log and the state live in memory. After a restart, this server begins again with its sample data. A real one would load the current state first.
- Without HTTP/2, browsers allow about six connections to one address across all tabs, and every open stream takes one.
- Some proxies collect responses before passing them on. If events arrive in clumps, turn off response buffering for `/events`.
- The server never checks how fast a client reads. Before you put it on the internet, disconnect clients that fall far behind. They catch up when they reconnect. `EventSource` can't send an authorization header, so use a cookie to sign people in.
- A new node can land outside the visible area, because the camera stays where it is.
- Every drawing hands the complete graph to the component. That is fine for a map someone can read. With thousands of nodes, draw less often and send only the part people are looking at.
- We tested in Chromium only, and not with real screen readers.

## Next steps

GraphSpotlight is MIT-licensed and in public alpha, so APIs can change. If you don't have a list of calls yet, [you can get one from OpenTelemetry traces](/blog/service-map-from-opentelemetry-traces/). The [service map example](/docs/guides/service-map.html) shows traffic and errors on the connections, and the [data reconciliation guide](/docs/concepts/data-reconciliation.html) explains how updates are merged by ID.

_Drafted with AI assistance. The code samples and numbers were run before publishing._
