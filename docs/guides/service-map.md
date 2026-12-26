---
title: Build a Service Map From OpenTelemetry Traces
description: A React example that turns OTLP JSON traces into a service map with latency, error rates and connection load. Includes the source code.
---

# Build a service map from traces

This React example turns OpenTelemetry traces into a map of services and calls.
It shows where failures start and which connection fills up first when traffic
grows.

[Open the service map](../../react/service-map/index.html) or
[view its source](../../source/examples/react/service-map/src/service-graph.tsx.html).

## Things to try

- Choose **Load** and drag **Traffic** to the right. The connections fill up like
  pipes. They turn amber from 80% and red above their capacity. A mark on the
  slider shows when the first connection is full.
- Select a connection to read its latency and errors. In **Load**, you can also
  change its capacity.
- Right-click a service, a connection or the free area for a menu. A long press
  works on touch screens, Shift+F10 on the keyboard.
- Open cards.example and choose **Play on map** to replay a failed request call
  by call.

## Use your own traces

Choose **Open OTLP JSON** and pick a file from the OpenTelemetry Collector's file
exporter. The file stays in your browser.

```yaml
exporters:
  file:
    path: ./traces.jsonl
service:
  pipelines:
    traces:
      receivers: [otlp]
      exporters: [file]
```

## How it works

| File                                                                                      | What it does                                                    |
| ----------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| [`otlp.ts`](../../source/examples/react/service-map/src/otlp.ts)                          | Reads OTLP JSON into flat spans                                 |
| [`service-map.ts`](../../source/examples/react/service-map/src/service-map.ts)            | Turns spans into services, connections, latency and error rates |
| [`load.ts`](../../source/examples/react/service-map/src/load.ts)                          | Computes how full each connection is                            |
| [`service-graph.tsx`](../../source/examples/react/service-map/src/service-graph.tsx.html) | Draws the cards, lanes, pipes and moving dots                   |
| [`outline.ts`](../../source/examples/react/service-map/src/outline.ts)                    | Arranges the map as an indented list on phones                  |
| [`context-menu.tsx`](../../source/examples/react/service-map/src/context-menu.tsx)        | Shows the app's own menu for a right-click or long press        |

- A connection exists where a span's parent belongs to another service. Databases
  and external APIs have no spans of their own, so they come from the attributes
  of the client span that called them.
- A service is failing from 5% errors and slow from a p95 of one second. Change
  both in `limits` in `service-map.ts`.
- Load is calls per minute divided by capacity. Traces do not contain capacities.
  The sample uses invented ones, and your own file starts with twice the busiest
  time window. The slider scales all traffic evenly.
- "Most failures start at" follows the failed spans of each failed trace down to
  the last one. It is a good first place to look, not proof of the cause.
- The pipes use the
  [Waterpipe edge visual](../concepts/custom-canvas-visuals.md#waterpipe-edges).
  The graph keeps its IDs while the slider moves, so every service stays in
  place.
- The list next to the map holds the same services and works with the keyboard
  and screen readers.
