---
title: Build a service map from OpenTelemetry traces
description: How spans become services, calls, error rates and load, and what a map drawn from traces cannot tell you.
date: 2026-12-23
topic: Tracing
cover: /blog/media/service-map-from-opentelemetry-traces/cover.webp
coverAlt: Part of a service map drawn as pipes. The pipes from payment to cards.example and from notifications to mail.example are red and over capacity.
---

A checkout fails. The trace viewer shows one failed request as a waterfall of
spans, and the next one, and the next. Each answers what happened to that
request. None of them shows which services call each other, or whether the
failures have a dependency in common.

A service map answers that, and the traces already contain what you need to
draw one. This post follows the data from the exported file to the picture. The
snippets come from our [service map example](/react/service-map/index.html),
whose sample is an invented shop: 1,237 generated traces with 15,988 spans.

## What is in the file

OpenTelemetry's
[file format](https://opentelemetry.io/docs/specs/otel/protocol/file-exporter/)
is JSON Lines, with one object per line. Spans are grouped by the resource that
produced them, and the resource carries `service.name`. This is one span of the
sample. The `payment` service is calling a card processor:

```json
{
  "traceId": "2e1f71cef9bedb8647ba932f5c499a19",
  "spanId": "1c4c0c44b5d0680a",
  "parentSpanId": "1c785ed1994d414c",
  "name": "POST /v1/authorize",
  "kind": 3,
  "startTimeUnixNano": "1772532903871970000",
  "endTimeUnixNano": "1772532905871970000",
  "attributes": [
    {
      "key": "server.address",
      "value": { "stringValue": "cards.example" }
    }
  ],
  "status": { "code": 2, "message": "Timed out after 2,000 ms" }
}
```

We left out two attributes. `kind: 3` is a client span, an outgoing call.
`code: 2` means error. The timestamps are strings because nanoseconds since 1970
do not fit exactly into a JavaScript number, so subtract them as `BigInt` or
split them first.

## From spans to connections

Nothing in the file says "checkout calls payment". You derive it: a connection
exists where a span's parent belongs to another service. If the parent has the
same service, the span is internal work and draws no line.

```ts [service-map.ts]
for (const caller of callers) {
  if (caller.service === span.service) continue
  const async = caller.kind === 'producer' || span.kind === 'consumer'
  // … record the call between the two services
}
```

`callers` is normally the one parent. Consumers that process messages in batches
often have no parent and use span links instead, so the example falls back to
those. If the parent is missing from the file, it draws nothing, because a
guessed caller would be worse than a gap.

Databases and external APIs usually send no spans. The only evidence of them is
the client span of the service that called. When no other service answered that
span, the example takes a name from its attributes:

```ts [service-map.ts]
const system = attributes['db.system.name'] ?? attributes['db.system']
const name =
  attributes['server.service.name'] ??
  attributes['peer.service'] ??
  (system === undefined ? undefined : attributes['db.namespace']) ??
  attributes['server.address'] ??
  system
```

The order matters, and so does what you leave out. This version identifies a
database by its name alone. Two servers that both host a database called `app`
would become one box. If that is your setup, add the server address to the ID.

The sample turns into 11 services, 7 databases and 2 external APIs, with 20
connections between them.

## Error rate and p95

Group the calls by connection and by time window. The error rate is failed calls
divided by all calls. For p95, sort the durations and take the value at 95% of
the list:

```ts [service-map.ts]
/** Nearest-rank percentile of ascending values. */
export function percentile(sorted: readonly number[], share: number): number {
  return sorted[Math.max(0, Math.ceil(sorted.length * share) - 1)] ?? 0
}
```

In the last five minutes of the sample, `payment` calls the card processor 75
times and 24 calls fail. That is 32% errors and a p95 of 2.0 seconds. Two
seconds is also the client's timeout, so this p95 shows when `payment` gave up.
How long the processor would have needed is unknown. Check for a timeout whenever
a percentile lands on a round number.

Status codes have a trap too. By the
[HTTP conventions](https://opentelemetry.io/docs/specs/semconv/http/http-spans/),
a 404 is left unset on the server span and should be an error on the client
span. The example marks a call as failed if either side did, so a connection can
look worse than the service behind it.

![Six services and dependencies from left to right. Storefront and api-gateway show 11% errors, checkout, payment and cards.example show 32%, and payments-db is healthy.](/blog/media/service-map-from-opentelemetry-traces/failing-path.webp 'The map reduced to the paths through payment. All data is synthetic.')

## Where failures start

Five boxes in that picture are red, but they do not all need attention first. For
each trace whose root span failed, the example follows the failed child spans
downward until no child has failed. Then it counts where those chains end. In
the last window, all 24 end at `cards.example`, and the app says "Most failures
start at cards.example".

Read that as a place to look first. It is no proof of a cause:

- The end of the chain is the last failure that was recorded. A service without
  instrumentation further down is invisible.
- A timeout is recorded by the caller. The network between the two, or an
  exhausted connection pool in `payment`, could produce the same span.
- If several child spans failed, the example follows the earliest one. With
  retries or parallel calls, that is a simplification.
- A trace whose root succeeded despite a failure further down is not counted.

## Load needs a number traces do not have

The cover picture answers another question: which connection fills up first if
traffic grows? Load is calls per minute divided by capacity. Traces give you the
first number, provided they were not sampled. They never contain the second.

The capacities in the sample are invented. For your own file, the example assumes
twice the busiest time window until you enter a real limit. The traffic slider
multiplies every connection by the same factor. At 150%, the 15 calls per minute
to the card processor become 22.5 against an invented limit of 19, which is 118%.
A real system would add retries and queues, so this is arithmetic and no
forecast.

## Drawing it in React

The example uses GraphSpotlight, our MIT-licensed graph library, which is in
public alpha. This is a smaller component with the same idea: pipes that fill
with load.

```sh
npm install @graphspotlight/react @graphspotlight/core @graphspotlight/layouts @graphspotlight/renderer
```

```tsx [ServiceMap.tsx]
import { useMemo } from 'react'
import type { RawGraph } from '@graphspotlight/core'
import { createHierarchicalLayout } from '@graphspotlight/layouts'
import { Graph } from '@graphspotlight/react'
import {
  CanvasGraphRenderer,
  createWaterpipeEdgeVisual
} from '@graphspotlight/renderer'

interface Peer {
  id: string
  name: string
}
interface Connection {
  id: string
  source: string
  target: string
  callsPerMinute: number
  capacity: number
}

const layout = createHierarchicalLayout({
  direction: 'LR',
  rankSpacing: 180,
  nodeSpacing: 70
})

const createRenderer = () =>
  new CanvasGraphRenderer<Peer, { load: number }>({
    visuals: {
      edge: createWaterpipeEdgeVisual<Peer, { load: number }>({
        utilization: 'load',
        width: 13,
        trackColor: '#dbe2f0',
        fillColor: (edge) =>
          (edge.data?.load ?? 0) > 100 ? '#d1293d' : '#3455ef'
      })
    }
  })

export function ServiceMap(props: {
  peers: Peer[]
  connections: Connection[]
  traffic: number
}) {
  const { peers, connections, traffic } = props
  const graph = useMemo<RawGraph<Peer, { load: number }>>(
    () => ({
      nodes: peers.map((peer) => ({
        id: peer.id,
        label: peer.name,
        data: peer
      })),
      edges: connections.map(
        ({ id, source, target, callsPerMinute, capacity }) => ({
          id,
          source,
          target,
          directed: true,
          data: { load: ((callsPerMinute * traffic) / capacity) * 100 }
        })
      )
    }),
    [peers, connections, traffic]
  )
  return (
    <Graph
      graph={graph}
      graphUpdatePolicy="preserve"
      layout={layout}
      rendererFactory={createRenderer}
      style={{ height: 480 }}
      ariaLabel="Service map"
    />
  )
}
```

`graphUpdatePolicy="preserve"` together with stable IDs keeps every service in
its place while `traffic` changes. The full example adds the cards, the lanes
between them and a list with the same information next to the map.

## What we have not tested

We checked the example with generated files only. It has not yet read an export
from a real Collector, where missing parents, older attribute names and much
larger files are likely. The example loads the whole file into the browser tab
and has no size limit or streaming, so start with a short recording.

You can [open the service map](/react/service-map/index.html) and load your own
OTLP JSON; the file stays in your browser. The
[guide](/docs/guides/service-map.html) shows the Collector setting and explains
each source file.

_Drafted with AI assistance. The code samples and numbers were run before publishing._
