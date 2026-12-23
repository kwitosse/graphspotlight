# Engine orchestration handoff

> Historical evidence. Measurements apply to the stated revision and test environment.

In the dense Canvas attribution sample, raster-preview pan spent about 0.1 ms
preparing the render and 2.2 ms inside Canvas, after about 41 ms waiting for its
first RAF. Neighborhood highlight requires an exact snapshot and render. In
the same shared-host sample,
highlight took about 175 ms from dispatch through `render:before` and 82 ms
inside Canvas painting. These are diagnostic boundaries from the 8,000-node,
48,000-edge dense fixture at `a6ed4eb`.
[Raw attribution](baseline-attribution.jsonl)

Repeat the same highlight action on a quiet host. Use the scheduler callback
entry and `render:before` to separate queue wait from snapshot preparation.
Record counts for scheduled callbacks, snapshots and actual renderer calls.
Use the same route, graph, display detail, event and camera for both sides.
Then check whether clamped zoom requests account for any repeated draws at
an identical viewport. Preserve final exact pixels, picking, lifecycle order
and batching. Keep any engine orchestration patch on its own review branch.
