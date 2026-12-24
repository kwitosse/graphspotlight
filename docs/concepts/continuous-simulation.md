---
title: Live Force Simulation for Graphs
description: Run a force layout step by step, drag nodes while neighbors react, and move the simulation to a worker. Includes size limits.
---

# Continuous simulation

Use an explicit simulation when people need to watch a force layout progress or
drag a node while its neighbors continue moving. A normal render, pan, selection
or resize never starts a solver. Existing `createForceLayout().run()` keeps its
previous behavior and defaults.

```ts
import { createForceSimulation } from '@graphspotlight/layouts'

const simulation = engine.startSimulation(
  createForceSimulation({ seed: 4, measuredCollision: true }),
  { fixedNodeIds: ['gateway'], maxTicks: 1000 }
)
simulation.pause()
await simulation.step() // one complete step, only while paused
simulation.reheat(0.8)
simulation.resume()
simulation.stop() // commits the most recently published complete frame
const result = await simulation.finished
```

The engine owns one clock and one session. Automatic progression publishes at
most 30 complete frames per second by default and permits only one numerical
request in flight. A paused manual step publishes one frame per explicit caller
request, outside that automatic rate limit. Each
request has a bounded tick count; each transaction has a finite total tick budget.
`getProgress()` and `simulation:progress` expose the last published tick and alpha.
`finished` resolves a terminal result even on failure; inspect `status`, `reason`,
`error` and `committed`. One started event has exactly one terminal event.

Preview positions drive picking, Canvas/PNG/SVG rendering and layers. Core
`snapshot()` and `viewSnapshot()` remain canonical until commit, so there is no
source mutation event per animation frame. Drag callbacks report preview
positions. Dragging stays inside the transaction: `cancel()` also restores that
drag. A host requiring each drag to persist immediately should cancel the
simulation before starting that editing interaction. `fixedNodeIds` and
`controlledNodeIds` need existing finite positions and refuse drag at pointer
start when using the shared GraphSpotlight input controller. React already uses it.
Terminal cleanup ends ownership of any held drag; its remaining move/up events
cannot silently turn into canonical editing after the transaction ends.

Stop commits only published positions. A private pending Worker reply is never
silently committed. Before the first complete frame, stop reports
`committed:false`. `stop({commit:false})`, `cancel()` and `dispose()` remove the
preview and release resources. Source/filter/group/measurement/geometry changes,
new layout/animation/simulation, unmount and destroy cancel the session. Camera
changes and appearance-only interactions continue; interactions that change the
effective body/text geometry cancel. Pausing releases display motion ownership;
resume reacquires it when an actual moving frame appears.

For explicit headless work or a host reduced-motion policy, pass `preview:false`.
Complete frames still drive progress and final commit, while presentation stays
canonical. Default preview mode requires a mounted renderer. Fixed source nodes
are omitted from the final patch; synthetic group centers update view-owned
positions and never become source nodes. Artifact routes and explicit label
placements are suppressed during preview, since they describe the old positions.

Store mutation observers execute after canonical publication and can fail or
perform reentrant writes. A terminal result may therefore contain both an error
and `committed:true`, with `appliedVersion` identifying our publication. Later
foreign mutations are preserved. The engine never promises rollback after Core
has published the final positions.

`createBrowserWorkerForceSimulation` uses the same kernel in one persistent,
explicitly owned Worker. It strips application data/attributes from transfer
objects, times out initialization/steps (default 10 seconds), validates complete
sequences and terminates on cancellation. Creating an idle source allocates no
Worker. Custom simulation sources must honor the session AbortSignal during
asynchronous initialization and dispose their owned resources idempotently.

The force source defaults to 5,000 nodes/20,000 edges and permits explicit budgets
up to hard ceilings of 20,000/100,000. Coordinates are bounded to ±1e9. Measured
collision uses padded body circumcircles and is an approximation; this is not a
non-overlap guarantee. CPU ticks remain synchronous, so choose a small
`ticksPerFrame` or the Worker source for larger graphs.

The [force example](../../vanilla/force-layout/index.html)
includes CPU/Worker start, pause/resume/step/reheat and commit/cancel controls.
