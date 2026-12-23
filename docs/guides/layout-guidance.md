# Choose a layout preset for a known shape

Compare suggested layouts for star, tree and cycle graphs. Use this to pick a
starting preset when you already know the shape of your graph.

<a href="/storybook/?path=/story/layout-guidance--compare-shape-presets" target="_self">Open the layout guidance comparison</a>.
Choose a star, a tree, or a cycle. For a selected seed, all three candidates
start from identical node IDs, edges and positions. The nine measured square
bodies have the same dimensions across fixtures. Seeds 20260910 and 82 change
the starting positions and the force random seed. The topology and node order
stay fixed.

| When the host knows the shape | Try                       | What the preset expresses                                                                                     |
| ----------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------- |
| A star with a known hub       | Rooted radial             | The hub is central and all one-hop neighbors share a ring.                                                    |
| A rooted dependency tree      | Strict top-to-bottom tree | Depth follows the directed parent-to-child links.                                                             |
| A cohort on one cycle         | One concentric ring       | All members have equal weight. Nodes are placed by stable key, which follows the cycle order in this fixture. |

Select the preview independently of the fixture. The table reports positions
in world units even when the viewport fits each preview separately. Open
**Seeded input and coordinates** to inspect the exact graph and results.
**Reset comparison** returns to the star, seed 20260910 and its shape preset.
Copy the example for the public SDK calls and the comparison procedure.

## Measurements

- **Padded node overlaps** count unordered pairs of intersecting 38 × 38
  rectangles, from 32 × 32 bodies with three units of padding on every side.
  Boundary touch is clear. Each candidate is checked against all 36 pairs,
  so the result includes every overlap for this fixture.
- **Mean and maximum movement** use the Euclidean distance from each node's
  own seeded starting position. Translation and rotation both count as
  movement. Lower movement helps preserve a reader's mental map and can
  coexist with overlaps. These metrics do not score edge crossings, labels
  or task comprehension.
- **Solver effort** is exposed as the requested 12 or 60 force ticks, with
  every other force option held fixed. Both force runs use the same collision
  radius covering the padded body. A tick count is a budget, so reaching it
  does not establish convergence. The structural layouts have no comparable
  tick count. Each has its own placement work.

The shape is supplied by the host. The recipe does not classify arbitrary
graphs, resolve mixed components or choose a winner from a weighted score.
The ring ordering claim applies to the synthetic keys used here. The
[Layout Lab](layout-lab.md) covers holding existing nodes, local updates and
apply/discard. The
[performance workbench](https://github.com/kwitosse/graphspotlight/tree/main/examples/performance)
covers browser timing profiles and Worker and renderer paths.

To check the copied recipe from installed SDK archives, run
`node scripts/check-layout-guidance-consumer.mjs`. Add `--profile` for a local
Node CPU timing sample. It reports the runtime, machine and per-case warm-up and
sample counts. The timed interval covers layout construction and execution,
with fixture construction and quality verification outside it. These small,
same-process samples describe that profile only.
