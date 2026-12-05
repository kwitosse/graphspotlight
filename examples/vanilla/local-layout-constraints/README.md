# Replace a card without publishing a partial layout

This synthetic fixture uses the public local-insertion and obstacle-routing APIs
in one detached Engine. It models a west and east placement region with a
directed cross-group edge. A measured fixed guard stands next to the west
terminal. The west terminal, guard and east terminal keep their positions.

The replacement removes the retiring card and its local edge, places the new
card in the freed slot and recalculates the complete route set. The taller card
changes the cross-group polyline. The positioner uses measured rectangles and
the explicit west/east bounds; the router uses node rectangles with its default
clearance. The placement regions describe where cards can sit. Routes may cross
their boundaries.

Copy `recipe.ts` into a consumer with matching installed versions of
`@graphspotlight/core`, `@graphspotlight/engine` and `@graphspotlight/layouts`.

```ts
import { attemptLocalReplacement, createConstraintFrame } from './recipe.js'

let published = await createConstraintFrame()
const initial = published

for (const scenario of ['placement-conflict', 'routing-conflict'] as const) {
  const refused = await attemptLocalReplacement(published, scenario)
  published = refused.frame
  console.log(refused.status, published === initial)
}

const accepted = await attemptLocalReplacement(published)
published = accepted.frame
console.log(accepted.status, published.routes)
```

The first refusal narrows the slot by one unit, and reports
`positions / region-too-small`. The second allows placement but requires the
west terminal's right port, where the guard blocks the exit, and reports
`routing / no-path` for `cross-group`. The candidate graph stays in its
detached Engine until the complete route set passes. Both refusals return the
same published frame, including its node positions, topology and route array.
Hosts with concurrent edits must check that the original publication is
still current before swapping a successfully prepared frame.

This fixture uses one explicit replacement and the ordinary layout defaults.
Its group bounds do not model nested transforms or a group-wall router.
Removing a card does not start an automatic compaction job.

From an authorized workspace, run the installed-tarball check:

```sh
node scripts/check-local-layout-constraints-consumer.mjs
```

It copies the recipe, checks the installed declarations, executes the fixture
outside the checkout and writes the retained and published coordinates, route
polylines and diagnostics to `dist/local-layout-constraints/report.json`.
