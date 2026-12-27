# Comparing graph libraries

This kit measures GraphSpotlight, React Flow, Cytoscape.js and Sigma.js with the
same graph, the same camera and the same input. It covers download size, time to
the first image, pan and zoom at 100, 500, 2,000 and 10,000 nodes, and what
keyboards and screen readers get by default.

`package-lock.json` fixes every version. Everything comes from npm,
GraphSpotlight in version `0.1.0-alpha.2`. The kit is separate from the
workspace, so it measures what users install.

## Run it

Use a computer with a real GPU, plug it in, close other apps and leave the
browser window in front. Keep the mouse off that window: moving it ends the
simulated drag. The full run takes 30 to 45 minutes.

```bash
cd benchmarks/library-comparison
npm ci --ignore-scripts
npm run build
node sizes.mjs
node a11y.mjs --channel chrome
node run.mjs --channel chrome
node summarize.mjs results.jsonl
```

A two-minute trial: `node run.mjs --channel chrome --nodes 100 --runs 1 --warmup 0`.
On a machine without a display add `--headless`. The summary warns if Chrome
drew without a GPU, because such timings say nothing about real devices.

## Results

Timings from a Mac with Apple M5:
[`0.1.0-alpha.2`, 24 December 2026](results/2026-12-24-apple-m5.md) and
[`0.1.0-alpha.1`, 23 December 2026](results/2026-12-23-apple-m5.md).

At up to 2,000 nodes GraphSpotlight shows its first image fastest. At 10,000
nodes Sigma.js shows its first image fastest, and it pans and zooms faster than
GraphSpotlight's default renderer. The optional WebGL renderer pans and
zooms as smoothly as Sigma.js.

Download size and keyboard support do not depend on the computer. These values
are for `0.1.0-alpha.2`, React Flow 13.1.0, Cytoscape.js 3.35.1 and Sigma.js
4.1.4.

| gzip, KB (React not included) | First download | Loaded later |
| ----------------------------- | -------------: | -----------: |
| React Flow                    |           90.2 |            0 |
| Sigma.js + graphology         |          115.7 |            0 |
| GraphSpotlight, `SlimGraph`   |          119.7 |         15.1 |
| GraphSpotlight, `Graph`       |          140.5 |         15.1 |
| Cytoscape.js                  |          144.1 |            0 |

GraphSpotlight loads its automatic first layout and a few less common parts only
when a graph needs them.

Later versions have more features and are larger. Measured the same way:

| gzip, KB (React not included) | `Graph` | `SlimGraph` |
| ----------------------------- | ------: | ----------: |
| `0.1.0-alpha.2`               |   140.5 |       119.7 |
| `0.1.0-alpha.6`               |   172.1 |       150.8 |
| Source after `0.1.0-alpha.6`  |   190.2 |       178.0 |

So both are now larger than Cytoscape.js. `pnpm bundle:size` in the repository
root measures the current source.

| By default     | Test nodes readable | Keyboard                           |
| -------------- | ------------------: | ---------------------------------- |
| GraphSpotlight |              3 of 3 | Select nodes and edges, move nodes |
| React Flow     |              3 of 3 | Select nodes and edges, move nodes |
| Cytoscape.js   |              0 of 3 | None                               |
| Sigma.js       |              0 of 3 | None                               |

## What is measured

- **Scene.** Six clusters, three edges per node, fixed positions, no labels, no
  arrows. No layout runs. All libraries start with the same camera, and
  screenshots (`--screenshots dir`) show the same picture.
- **First image.** From parsing the graph's JSON until every node and edge is
  drawn and two more frames have passed. Loading and compiling the scripts is
  not included; the download size covers that side. The size is a minified
  esbuild bundle with code splitting.
- **Pan.** Real mouse input through Chrome, dragged across the background for
  three seconds along the same path.
- **Zoom.** The library's own API follows the same path from 1x to 4x and back.
- **Wheel.** Real wheel input. Libraries react to a wheel step differently and
  reach different zoom levels, so these numbers support the others and do not
  rank anything.
- **Updates per second.** Frames, or redraws reported by the library if those
  are fewer. A frame that shows the old picture does not count. React Flow has
  no redraw event, so its camera style changes are counted. The WebGL preview
  of Cytoscape.js reports nothing, so only its frames count.
- **Blank.** An empty page. It shows the ceiling of the display.

Each measurement uses a fresh browser context. The order of the libraries
rotates every round. One warm-up round is thrown away and five are kept. Tables
show the median with minimum and maximum. A library that needs more than two
minutes for one round is marked as aborted and skipped at larger sizes.

`--trace` also counts the frames Chrome really presented. It costs some time per
frame, so keep it out of the published run.

## Settings that differ from the defaults

| Library        | Setting                                                            |
| -------------- | ------------------------------------------------------------------ |
| GraphSpotlight | Wider zoom limits; edge width grows with zoom (`worldEdgeStroke`)  |
| React Flow     | Wider zoom limits; a small memoized node component; straight edges |
| Cytoscape.js   | `haystack` edges, its fastest straight edge                        |
| Sigma.js       | Node and edge sizes grow with zoom, no minimum edge or node size   |

GraphSpotlight and React Flow run inside React, as most people install them. The
two WebGL rows are options, not defaults: `@graphspotlight/renderer-webgl`, and
the WebGL preview in Cytoscape.js.

## What it leaves out

Labels, layouts, custom node designs, editing, memory use and other browsers.
React Flow draws nodes as HTML, which is its main strength and is not used here.
The accessibility check reads Chrome's accessibility tree and presses keys. It
does not replace a test with a screen reader.

The authors of GraphSpotlight wrote this comparison.
