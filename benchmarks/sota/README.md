# Benchmarks against the state of the art

One command measures the whole library and the best alternatives:

```bash
pnpm install && pnpm build
npm ci --ignore-scripts --prefix benchmarks/sota
node benchmarks/sota/run.mjs
```

It writes `results/latest.json` (raw data) and `results/latest.md` (report). The
full run takes about two hours, `--quick` about a minute. `--areas core,layout`
limits the areas and `--own` skips the other libraries. `--shard 1/3` runs one
of three parts, which pull requests measure on three computers at once.

`SOTA_CHROMIUM=/path/to/chrome` picks a browser, `SOTA_CHANNEL=chrome` an
installed one. `SOTA_HEADED=1` shows it, which real graphics cards may need.

## The page in the docs

`docs/compare/benchmarks.md` shows the main results. After a new full run, keep
its raw data and write the page from it:

```bash
node benchmarks/sota/run.mjs --out benchmarks/sota/results/<date>-<name>
node benchmarks/sota/page.mjs benchmarks/sota/results/<date>-<name>.json
```

`tests/benchmark-page.test.ts` fails when the page and its raw data differ. The
sentences between the tables are in `page.mjs`. Read them again after each run,
because the numbers may no longer support them.

## What is measured

| Area             | Cases                                                        | Compared with                                                                                                  |
| ---------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `core`           | Load and change 100 to 1,000,000 nodes, memory               | graphology                                                                                                     |
| `layout-layered` | Time and quality of hierarchies                              | ELK, dagre, Graphviz `dot`                                                                                     |
| `layout-grouped` | Hierarchies with open groups, and edges through other groups | ELK, Graphviz clusters                                                                                         |
| `layout-tree`    | Time and quality of trees                                    | ELK, dagre                                                                                                     |
| `layout-force`   | Time and quality of organic layouts                          | graphology ForceAtlas2, d3-force, Cytoscape.js `cose` and fCoSE, G6, Graphviz `neato` and `sfdp`, ELK `stress` |
| `routing`        | Edges around nodes, at first, again and after a drag         | Straight edges, and ELK around its own nodes                                                                   |
| `stability`      | 100 small changes: movement, quality against a fresh start   | The own fresh layout                                                                                           |
| `analysis`       | Time and correctness                                         | graphology                                                                                                     |
| `browser`        | First image, pan, zoom, hover, drag, idle work               | Sigma.js, Cytoscape.js, G6, React Flow, vis-network, force-graph, cosmos.gl                                    |
| `browser-labels` | The same with names, and 10,000 names in one view            | None                                                                                                           |
| `input`          | Mouse, touch and keys: script and delay until the frame      | None                                                                                                           |
| `labels`         | Labels that cover each other or vanish while zooming in      | None offers the boxes                                                                                          |
| `updates`        | One changed node or 5 new ones per frame                     | The same change through the props of React and Vue, and the libraries of `browser` without cosmos.gl           |
| `cards`          | 1,000 React components as nodes: pan, zoom, change one       | React Flow                                                                                                     |
| `memory`         | After loading 1,000 and 5,000 nodes                          | The libraries of `browser`                                                                                     |
| `live-data`      | 50 new nodes per second for one minute                       | The same through the props of React and Vue                                                                    |
| `navigation`     | Five tasks in a large graph: what people do and wait for     | None                                                                                                           |
| `leak`           | Memory after 100 times create and destroy                    | None                                                                                                           |
| `size`           | Download                                                     | See `../library-comparison`                                                                                    |

`node benchmarks/sota/organic-rules.mjs` counts how many more edges cross when
`createOrganicLayout` follows rules, and how shapes change the picture. It prints a table and is not part of a run.

`node benchmarks/sota/orthogonal.mjs` compares `createOrthogonalLayout` with the
other ways to right-angled edges. It prints tables and is not part of a run.

Graphs come from `graphs.mjs` with a fixed seed: trees, layered graphs,
scale-free, grid, dense, clustered, steps in groups and many components. The four real graphs are
in this repository: imports of [Hono](https://github.com/honojs/hono) (MIT),
the AdventureWorks database schema (MIT, Microsoft), the packages behind
`create-react-app` from the npm registry, and the imports of this repository.

## Rules

- Each case has its own process. A warm-up is thrown away, then up to 10 runs
  follow within a time limit. The raw data lists every sample.
- `routing` warms up with 20 runs in graphs with fewer than 1,000 edges, and with
  one run in larger ones. Before 2026-12-27 it was one run everywhere, so do not
  compare `time` with older results.
- "first image" ends when all nodes and edges are painted. Before 2026-12-29 it
  ended for force-graph often at a frame without edges (1,000 nodes and more), and
  for cosmos.gl after an empty frame. Do not compare those values with older results.
- "script" is JavaScript time per frame and holds on any computer. "frame p95"
  needs a real graphics card: without one, Chrome draws WebGL in software and the
  value says nothing.
- `input` sends real events at 60 Hz. "script p95" is the work of the events and
  their frame. "frame p95" is the delay until the frame is ready.
- `stability` with "tidy after changes" makes 100 changes with `keepOrder` and then
  runs `createTidyLayout` until it finds nothing better. How many crossings remain
  depends on the changes, so there are six series.
- `updates` changes a graph in every frame. `graphspotlight` calls the engine,
  `graphspotlight-react` and `graphspotlight-vue` pass a new graph as a prop, in
  which all other items are the same objects. "add 5 without a place" leaves the
  search for a free spot to the graph. "main thread" also counts painting: without
  a graphics card it can happen inside the script or after it. A change that costs more than twice
  as much through a prop is a fault.
- `memory` counts JavaScript objects, elements of the page and arrays. "heap" is
  only the first of them. The code of a library counts too. Therefore every page
  is a bundle of its own and loads only what it uses of a library, as an app does.
- All libraries of `browser` show the same picture. React Flow gets its nodes as
  props and is without `hover`, because it marks nodes with CSS alone. vis-network,
  force-graph and cosmos.gl run without their simulation. react-force-graph draws
  with force-graph.
- `live-data` moves the pointer all the time. "Memory per new node" contains the
  data of the app. "Moved nodes" counts those of the first 5,000 that did not
  keep their place, checked every second. "Pointer delay" contains painting, so it
  needs a real graphics card like "frame p95".
- `navigation` works in a React app with the ready-made parts, as in
  [the guide](../../docs/guides/explore.md), with 12 departments and 120 teams. The
  tasks: open the graph, find a service by name, see its neighbors in another
  team, go back to the overview, and find what failed in a team. A step is one
  click, one turn of the wheel or one word. The waiting time includes camera
  moves, but not the time that people need to read.
- Crossings of graphs with more than 5,000 edges come from a sample.
- All layouts get the same node sizes. ForceAtlas2 has no unit of length, so its
  result is scaled to a mean edge length of 160.
- libavoid is missing, because its license (LGPL) needs a decision first. yFiles
  and Ogma are missing, because their licenses do not allow it.

## Customizations

`browser/customizations.ts` makes ten typical changes to the look and behavior,
each with the public packages only. One command counts their lines and measures
the script time per frame with 10,000 nodes and 20,000 edges:

```bash
node benchmarks/sota/customizations.mjs
```

`--base ../other-checkout` measures the built packages of another checkout in
turns with these. `--only charts,ownShape` and `--actions pan,zoom` limit the
run. `--renderer webgl` measures the five that WebGL can draw. `update` changes the
data of one node per frame. `--actions rules` evaluates all style rules anew, as
at the start. Without a graphics card the pictures take long, so the
full run needs a few minutes.

## The choice of the first picture

`first-picture.mjs` draws 95 real graphs and checks whether `createAutoLayout()` chooses
well. [Method and result](first-picture/README.md).

## Compare two versions

```bash
node benchmarks/sota/compare.mjs base.json head.json
```

This fails when a value that is the same on every computer gets more than 5 %
worse, or a time more than 25 %. Pull requests run it with both versions on the
same machine. For a time closer than that, use a quiet computer. If a package
has to grow by more, `ACCEPTED` in `compare.mjs` names its new size and why.
