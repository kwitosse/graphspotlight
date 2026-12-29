# Benchmark report

2026-12-28, commit 5ee64c5a, Node.js v22.24.0, Intel(R) Xeon(R) Processor @ 2.10GHz, 4 cores, linux 6.18.44-fc-v5796 x64.

Lower is better everywhere. Times are medians. "script" is JavaScript time
per frame, which does not depend on the graphics card. "frame p95" does.

## Layout quality index

Against the best other library in each single metric. 1 means as good as
all of them at once.

| Family | Library | Index |
| --- | --- | ---: |
| layered | graphspotlight | 0.948 |
| layered | elk | 1.65 |
| layered | dagre | 2.64 |
| layered | graphviz | 0.679 |
| grouped | graphspotlight | 0.956 |
| grouped | graphspotlight-orthogonal | 1.29 |
| grouped | elk | 1.02 |
| grouped | graphviz | 0.983 |
| tree | graphspotlight | 0.957 |
| tree | elk | 1.13 |
| tree | dagre | 0.886 |
| force | graphspotlight | 0.764 |
| force | graphspotlight-compact | 1.05 |
| force | graphspotlight-stress | 0.875 |
| force | graphspotlight-force | 1.57 |
| force | graphspotlight-force-atlas | 0.861 |
| force | forceatlas2 | 2.9 |
| force | d3-force | 2.61 |
| force | graphviz | 1.96 |
| force | graphviz-sfdp | 1.53 |
| force | elk-stress | 1.67 |
| force | cytoscape | 3.47 |
| force | fcose | 2.38 |
| force | g6 | 3.47 |

## core

| Case | Metric | graphspotlight | graphology |
| --- | --- | ---: | ---: |
| 100 | load (ms) | 0.387 | 0.304 |
| 100 | heap (MB) | 0.0711 | 0.0755 |
| 100 | batch of 1,000 (ms) | 0.0393 | 0.00876 |
| 100 | read (µs) | 0.8 | 0.861 |
| 100 | neighbors (µs) | 3.23 | 2.85 |
| 100 | move (µs) | 2.52 | 1.33 |
| 100 | attribute (µs) | 2.95 | 0.851 |
| 100 | add-node (µs) | 1.97 | 0.904 |
| 100 | add-edge (µs) | 3.47 | 2.32 |
| 100 | remove-edge (µs) | 3.21 | 1.52 |
| 100 | remove-node (µs) | 11.3 | 4.21 |
| 1000 | load (ms) | 1.79 | 2 |
| 1000 | heap (MB) | 0.672 | 0.684 |
| 1000 | batch of 1,000 (ms) | 0.334 | 0.109 |
| 1000 | read (µs) | 0.473 | 0.575 |
| 1000 | neighbors (µs) | 4.79 | 1.73 |
| 1000 | move (µs) | 3.52 | 0.641 |
| 1000 | attribute (µs) | 3.27 | 0.532 |
| 1000 | add-node (µs) | 2.62 | 0.458 |
| 1000 | add-edge (µs) | 4.09 | 1.47 |
| 1000 | remove-edge (µs) | 5.63 | 1.42 |
| 1000 | remove-node (µs) | 19.4 | 5.55 |
| 10000 | load (ms) | 17.4 | 41.8 |
| 10000 | heap (MB) | 7.22 | 9.5 |
| 10000 | batch of 1,000 (ms) | 0.851 | 0.358 |
| 10000 | read (µs) | 0.554 | 0.543 |
| 10000 | neighbors (µs) | 6.44 | 2.35 |
| 10000 | move (µs) | 2.3 | 0.628 |
| 10000 | attribute (µs) | 1.95 | 0.519 |
| 10000 | add-node (µs) | 2.15 | 0.684 |
| 10000 | add-edge (µs) | 3.74 | 1.71 |
| 10000 | remove-edge (µs) | 4.34 | 1.86 |
| 10000 | remove-node (µs) | 17.4 | 7.39 |
| 100000 | load (ms) | 208 | 584 |
| 100000 | heap (MB) | 69.4 | 97.3 |
| 100000 | batch of 1,000 (ms) | 1.67 | 0.382 |
| 100000 | read (µs) | 0.619 | 0.613 |
| 100000 | neighbors (µs) | 9.82 | 4 |
| 100000 | move (µs) | 2.36 | 0.666 |
| 100000 | attribute (µs) | 1.82 | 0.537 |
| 100000 | add-node (µs) | 2.59 | 0.901 |
| 100000 | add-edge (µs) | 4.55 | 2.17 |
| 100000 | remove-edge (µs) | 4.3 | 2.88 |
| 100000 | remove-node (µs) | 26 | 12.2 |
| 1000000 | load (ms) | 4,085 | 9,192 |
| 1000000 | heap (MB) | 672 | 957 |
| 1000000 | batch of 1,000 (ms) | 1.51 | 0.561 |
| 1000000 | read (µs) | 0.703 | 0.834 |
| 1000000 | neighbors (µs) | 13.7 | 4.77 |
| 1000000 | move (µs) | 3.25 | 0.849 |
| 1000000 | attribute (µs) | 2.13 | 0.855 |
| 1000000 | add-node (µs) | 2.93 | 1.13 |
| 1000000 | add-edge (µs) | 6.75 | 3.21 |
| 1000000 | remove-edge (µs) | 7.07 | 4.27 |
| 1000000 | remove-node (µs) | 41.5 | 15.5 |

## layout-layered

| Case | Metric | graphspotlight | elk | dagre | graphviz |
| --- | --- | ---: | ---: | ---: | ---: |
| dag-100 | time (ms) | 31.6 | 70.5 | 55.6 | 18.1 |
| dag-100 | longest block (ms) | 23.9 |  |  |  |
| dag-100 | not repeatable | 0 | 0 | 0 | 0 |
| dag-100 | crossings | 45 | 69 | 81 | 48 |
| dag-100 | overlaps | 0 | 0 | 0 | 0 |
| dag-100 | throughNodes | 0 | 5 | 13 | 0 |
| dag-100 | stress | 0.171 | 0.241 | 0.308 | 0.17 |
| dag-100 | edgeLengthVariation | 0.673 | 0.84 | 0.82 | 0.683 |
| dag-100 | bendsPerEdge | 0.155 | 0.132 | 0.922 | 0.116 |
| dag-100 | areaPerNode | 7.95 | 22.3 | 15.3 | 8.94 |
| dag-100 | angularLoss | 0.491 | 0.492 | 0.458 | 0.418 |
| dag-1000 | time (ms) | 338 | 804 | 5,745 | 318 |
| dag-1000 | longest block (ms) | 335 |  |  |  |
| dag-1000 | not repeatable | 0 | 0 | 0 | 0 |
| dag-1000 | crossings | 775 | 1,610 | 2,556 | 1,000 |
| dag-1000 | overlaps | 0 | 0 | 0 | 0 |
| dag-1000 | throughNodes | 0 | 129 | 821 | 0 |
| dag-1000 | stress | 0.0798 | 0.167 | 0.413 | 0.116 |
| dag-1000 | edgeLengthVariation | 0.718 | 1.07 | 1.47 | 0.845 |
| dag-1000 | bendsPerEdge | 0.197 | 0.145 | 0.937 | 0.215 |
| dag-1000 | areaPerNode | 7.5 | 89.4 | 38.3 | 7.61 |
| dag-1000 | angularLoss | 0.475 | 0.546 | 0.406 | 0.448 |
| tree-1000 | time (ms) | 43.7 | 275 | 318 | 162 |
| tree-1000 | longest block (ms) | 46.3 |  |  |  |
| tree-1000 | not repeatable | 0 | 0 | 0 | 0 |
| tree-1000 | crossings | 0 | 0 | 0 | 0 |
| tree-1000 | overlaps | 0 | 0 | 0 | 0 |
| tree-1000 | throughNodes | 0 | 0 | 21 | 0 |
| tree-1000 | stress | 0.323 | 0.333 | 0.323 | 0.324 |
| tree-1000 | edgeLengthVariation | 3.65 | 3.34 | 3.48 | 3.81 |
| tree-1000 | bendsPerEdge | 0.0601 | 0 | 0.896 | 0.019 |
| tree-1000 | areaPerNode | 20.7 | 112 | 20.7 | 20 |
| tree-1000 | angularLoss | 0.669 | 0.641 | 0.567 | 0.644 |
| scale-free-100 | time (ms) | 85 | 158 | 86.4 | 51.7 |
| scale-free-100 | longest block (ms) | 107 |  |  |  |
| scale-free-100 | not repeatable | 0 | 0 | 0 | 0 |
| scale-free-100 | crossings | 442 | 667 | 1,034 | 450 |
| scale-free-100 | overlaps | 0 | 0 | 0 | 0 |
| scale-free-100 | throughNodes | 0 | 25 | 72 | 0 |
| scale-free-100 | stress | 0.265 | 0.28 | 0.329 | 0.332 |
| scale-free-100 | edgeLengthVariation | 0.892 | 0.847 | 0.755 | 0.973 |
| scale-free-100 | bendsPerEdge | 0.611 | 0.762 | 1.35 | 1.12 |
| scale-free-100 | areaPerNode | 28.7 | 69.8 | 68.4 | 74.3 |
| scale-free-100 | angularLoss | 0.681 | 0.535 | 0.665 | 0.603 |
| components-1000 | time (ms) | 238 | 381 | 744 | 273 |
| components-1000 | longest block (ms) | 212 |  |  |  |
| components-1000 | not repeatable | 0 | 0 | 0 | 0 |
| components-1000 | crossings | 1,209 | 1,549 | 2,340 | 1,174 |
| components-1000 | overlaps | 0 | 0 | 0 | 0 |
| components-1000 | throughNodes | 0 | 72 | 435 | 0 |
| components-1000 | stress | 0.321 | 0.357 | 0.393 | 0.347 |
| components-1000 | edgeLengthVariation | 1.39 | 1.81 | 1.8 | 1.63 |
| components-1000 | bendsPerEdge | 0.31 | 0.235 | 0.91 | 0.327 |
| components-1000 | areaPerNode | 22.6 | 72.9 | 52.7 | 49.7 |
| components-1000 | angularLoss | 0.582 | 0.542 | 0.39 | 0.532 |
| real-hono-imports | time (ms) | 256 | 335 | 226 | 220 |
| real-hono-imports | longest block (ms) | 241 |  |  |  |
| real-hono-imports | not repeatable | 0 | 0 | 0 | 0 |
| real-hono-imports | crossings | 2,840 | 5,793 | 5,018 | 2,856 |
| real-hono-imports | overlaps | 0 | 0 | 0 | 0 |
| real-hono-imports | throughNodes | 0 | 44 | 140 | 1 |
| real-hono-imports | stress | 0.295 | 0.289 | 0.326 | 0.3 |
| real-hono-imports | edgeLengthVariation | 1.09 | 0.838 | 0.881 | 1.05 |
| real-hono-imports | bendsPerEdge | 0.843 | 1.04 | 1.49 | 1.55 |
| real-hono-imports | areaPerNode | 39.2 | 112 | 67.9 | 68.7 |
| real-hono-imports | angularLoss | 0.823 | 0.792 | 0.716 | 0.789 |
| real-adventureworks | time (ms) | 27.2 | 63.8 | 23.4 | 14.3 |
| real-adventureworks | longest block (ms) | 26.8 |  |  |  |
| real-adventureworks | not repeatable | 0 | 0 | 0 | 0 |
| real-adventureworks | crossings | 33 | 74 | 138 | 38 |
| real-adventureworks | overlaps | 0 | 0 | 0 | 0 |
| real-adventureworks | throughNodes | 0 | 5 | 36 | 0 |
| real-adventureworks | stress | 0.265 | 0.307 | 0.4 | 0.229 |
| real-adventureworks | edgeLengthVariation | 1.1 | 0.975 | 0.893 | 0.833 |
| real-adventureworks | bendsPerEdge | 0.267 | 0.384 | 1.12 | 0.337 |
| real-adventureworks | areaPerNode | 20.1 | 30.9 | 16.2 | 14.6 |
| real-adventureworks | angularLoss | 0.615 | 0.601 | 0.576 | 0.576 |
| real-cra-packages | time (ms) | 23.1 | 50 | 20.2 | 11.9 |
| real-cra-packages | longest block (ms) | 21 |  |  |  |
| real-cra-packages | not repeatable | 0 | 0 | 0 | 0 |
| real-cra-packages | crossings | 29 | 29 | 46 | 26 |
| real-cra-packages | overlaps | 0 | 0 | 0 | 0 |
| real-cra-packages | throughNodes | 0 | 4 | 12 | 0 |
| real-cra-packages | stress | 0.276 | 0.278 | 0.347 | 0.309 |
| real-cra-packages | edgeLengthVariation | 0.822 | 0.91 | 1.05 | 0.98 |
| real-cra-packages | bendsPerEdge | 0.238 | 0.226 | 0.976 | 0.31 |
| real-cra-packages | areaPerNode | 9.93 | 15.4 | 15.1 | 12.2 |
| real-cra-packages | angularLoss | 0.601 | 0.532 | 0.424 | 0.543 |

## layout-grouped

| Case | Metric | graphspotlight | graphspotlight-orthogonal | elk | graphviz |
| --- | --- | ---: | ---: | ---: | ---: |
| grouped-48 | time (ms) | 22.5 | 21.6 | 62.5 | 9.74 |
| grouped-48 | longest block (ms) | 18.5 | 18.4 |  |  |
| grouped-48 | not repeatable | 0 | 0 | 0 | 0 |
| grouped-48 | crossings | 4 | 6 | 6 | 16 |
| grouped-48 | overlaps | 0 | 0 | 0 | 0 |
| grouped-48 | throughNodes | 0 | 0 | 0 | 0 |
| grouped-48 | throughGroups | 0 | 0 | 0 | 1 |
| grouped-48 | stress | 0.347 | 0.347 | 0.362 | 0.289 |
| grouped-48 | edgeLengthVariation | 1.33 | 1.23 | 1.46 | 1.3 |
| grouped-48 | bendsPerEdge | 0.237 | 1.56 | 1.59 | 0.356 |
| grouped-48 | areaPerNode | 12.1 | 12.1 | 15.9 | 21 |
| grouped-48 | angularLoss | 0.454 | 0.605 | 0.49 | 0.413 |
| grouped-120 | time (ms) | 58.6 | 65.5 | 115 | 24.8 |
| grouped-120 | longest block (ms) | 64.7 | 59.3 |  |  |
| grouped-120 | not repeatable | 0 | 0 | 0 | 0 |
| grouped-120 | crossings | 21 | 25 | 24 | 36 |
| grouped-120 | overlaps | 0 | 0 | 0 | 0 |
| grouped-120 | throughNodes | 0 | 0 | 5 | 0 |
| grouped-120 | throughGroups | 0 | 0 | 0 | 3 |
| grouped-120 | stress | 0.288 | 0.289 | 0.317 | 0.46 |
| grouped-120 | edgeLengthVariation | 1.4 | 1.31 | 1.62 | 2.06 |
| grouped-120 | bendsPerEdge | 0.295 | 1.7 | 1.45 | 0.329 |
| grouped-120 | areaPerNode | 27 | 27.1 | 32.8 | 30.3 |
| grouped-120 | angularLoss | 0.454 | 0.658 | 0.52 | 0.467 |
| grouped-300 | time (ms) | 244 | 224 | 335 | 66.5 |
| grouped-300 | longest block (ms) | 244 | 221 |  |  |
| grouped-300 | not repeatable | 0 | 0 | 0 | 0 |
| grouped-300 | crossings | 246 | 328 | 236 | 559 |
| grouped-300 | overlaps | 0 | 0 | 0 | 0 |
| grouped-300 | throughNodes | 0 | 0 | 8 | 0 |
| grouped-300 | throughGroups | 6 | 10 | 0 | 84 |
| grouped-300 | stress | 0.328 | 0.329 | 0.385 | 0.401 |
| grouped-300 | edgeLengthVariation | 1.68 | 1.58 | 2.17 | 2.18 |
| grouped-300 | bendsPerEdge | 0.426 | 1.98 | 1.64 | 0.632 |
| grouped-300 | areaPerNode | 23.7 | 24.5 | 66.1 | 30.5 |
| grouped-300 | angularLoss | 0.466 | 0.688 | 0.54 | 0.48 |

## layout-tree

| Case | Metric | graphspotlight | elk | dagre |
| --- | --- | ---: | ---: | ---: |
| tree-100 | time (ms) | 2.52 | 36.8 | 25.4 |
| tree-100 | longest block (ms) | 2.06 |  |  |
| tree-100 | not repeatable | 0 | 0 | 0 |
| tree-100 | crossings | 0 | 0 | 0 |
| tree-100 | overlaps | 0 | 0 | 0 |
| tree-100 | throughNodes | 0 | 8 | 1 |
| tree-100 | stress | 0.298 | 0.3 | 0.299 |
| tree-100 | edgeLengthVariation | 1.53 | 1.61 | 1.37 |
| tree-100 | bendsPerEdge | 0 | 0 | 0.869 |
| tree-100 | areaPerNode | 10.6 | 5.97 | 14.2 |
| tree-100 | angularLoss | 0.615 | 0.68 | 0.661 |
| tree-1000 | time (ms) | 14.2 | 260 | 224 |
| tree-1000 | longest block (ms) | 14.1 |  |  |
| tree-1000 | not repeatable | 0 | 0 | 0 |
| tree-1000 | crossings | 0 | 0 | 0 |
| tree-1000 | overlaps | 0 | 0 | 0 |
| tree-1000 | throughNodes | 0 | 164 | 21 |
| tree-1000 | stress | 0.322 | 0.322 | 0.323 |
| tree-1000 | edgeLengthVariation | 3.31 | 3.85 | 3.48 |
| tree-1000 | bendsPerEdge | 1.76 | 0 | 0.896 |
| tree-1000 | areaPerNode | 15.4 | 8.43 | 20.7 |
| tree-1000 | angularLoss | 0.858 | 0.67 | 0.567 |
| tree-10000 | time (ms) | 159 |  |  |
| tree-10000 | longest block (ms) | 138 |  |  |
| tree-10000 | not repeatable | 0 |  |  |
| tree-10000 | crossings | 0 |  |  |
| tree-10000 | overlaps | 0 |  |  |
| tree-10000 | throughNodes | 0 |  |  |
| tree-10000 | stress | 0.327 |  |  |
| tree-10000 | edgeLengthVariation | 7.97 |  |  |
| tree-10000 | bendsPerEdge | 1.74 |  |  |
| tree-10000 | areaPerNode | 20.4 |  |  |
| tree-10000 | angularLoss | 0.833 |  |  |

## layout-force

| Case | Metric | graphspotlight | graphspotlight-compact | graphspotlight-stress | graphspotlight-force | graphspotlight-force-atlas | forceatlas2 | d3-force | graphviz | graphviz-sfdp | elk-stress | cytoscape | fcose | g6 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| tree-100 | time (ms) | 30.9 | 34.7 | 16.7 | 64.9 | 19.9 | 19.3 | 88.2 | 48.6 | 39.1 | 1,459 | 242 | 32.9 | 84.5 |
| tree-100 | longest block (ms) | 20.6 | 20.5 | 12.6 | 64.7 | 12.7 |  |  |  |  |  |  |  |  |
| tree-100 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 1 | 1 | 0 |
| tree-100 | crossings | 3 | 7 | 14 | 36 | 3 | 6 | 36 | 13 | 16 | 12 | 13 | 14 | 7 |
| tree-100 | overlaps | 0 | 0 | 0 | 0 | 0 | 42 | 0 | 18 | 0 | 12 | 19 | 0 | 64 |
| tree-100 | throughNodes | 2 | 23 | 24 | 34 | 2 | 15 | 30 | 27 | 22 | 19 | 22 | 18 | 60 |
| tree-100 | stress | 0.124 | 0.112 | 0.0965 | 0.162 | 0.125 | 0.144 | 0.191 | 0.0966 | 0.187 | 0.0988 | 0.159 | 0.139 | 0.166 |
| tree-100 | edgeLengthVariation | 0.582 | 0.399 | 0.175 | 0.365 | 0.821 | 0.832 | 0.561 | 0.163 | 0.557 | 0.177 | 0.319 | 0.293 | 1.03 |
| tree-100 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| tree-100 | areaPerNode | 19.8 | 3.27 | 9.08 | 4.55 | 31.6 | 12.2 | 4.1 | 6.81 | 10.9 | 6.8 | 5.35 | 3.27 | 15.4 |
| tree-100 | angularLoss | 0.499 | 0.584 | 0.657 | 0.574 | 0.472 | 0.52 | 0.535 | 0.647 | 0.732 | 0.616 | 0.648 | 0.594 | 0.621 |
| tree-1000 | time (ms) | 292 | 453 | 71.8 | 1,186 | 106 | 1,086 | 1,507 | 2,896 | 8,778 |  | 21,743 | 389 | 5,803 |
| tree-1000 | longest block (ms) | 20.3 | 20.3 | 14.9 | 1,117 | 13 |  |  |  |  |  |  |  |  |
| tree-1000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |  | 1 | 1 | 0 |
| tree-1000 | crossings | 146 | 303 | 14,959 | 1,131 | 175 | 208 | 1,298 | 2,489 | 493 |  | 1,061 | 1,393 | 41 |
| tree-1000 | overlaps | 0 | 0 | 0 | 0 | 0 | 753 | 87 | 1,449 | 0 |  | 742 | 1,051 | 1,428 |
| tree-1000 | throughNodes | 176 | 516 | 1,907 | 1,120 | 234 | 945 | 1,002 | 4,212 | 311 |  | 1,729 | 2,378 | 2,345 |
| tree-1000 | stress | 0.152 | 0.15 | 0.197 | 0.171 | 0.153 | 0.187 | 0.193 | 0.124 | 0.754 |  | 0.21 | 0.202 | 0.172 |
| tree-1000 | edgeLengthVariation | 0.882 | 0.583 | 0.815 | 0.532 | 1.17 | 1.35 | 0.824 | 0.301 | 2.91 |  | 0.459 | 0.372 | 2.11 |
| tree-1000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |  | 0 | 0 | 0 |
| tree-1000 | areaPerNode | 19.4 | 2.82 | 97.4 | 4.2 | 24.7 | 8.78 | 3.77 | 1.86 | 14,162 |  | 2.69 | 1.58 | 43.6 |
| tree-1000 | angularLoss | 0.542 | 0.667 | 0.82 | 0.681 | 0.569 | 0.599 | 0.649 | 0.737 | 0.749 |  | 0.692 | 0.689 | 0.789 |
| dag-100 | time (ms) | 29.5 | 32.5 | 12.2 | 57.1 | 17.4 | 17.1 | 81 | 43.2 | 31.5 | 1,229 | 203 | 63.2 | 82.1 |
| dag-100 | longest block (ms) | 20.5 | 20.6 | 12.3 | 56.3 | 12.2 |  |  |  |  |  |  |  |  |
| dag-100 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 1 | 0 |
| dag-100 | crossings | 44 | 59 | 53 | 118 | 39 | 50 | 170 | 58 | 63 | 64 | 58 | 79 | 61 |
| dag-100 | overlaps | 0 | 0 | 0 | 0 | 0 | 25 | 0 | 9 | 0 | 10 | 22 | 7 | 34 |
| dag-100 | throughNodes | 11 | 36 | 23 | 50 | 16 | 26 | 76 | 32 | 32 | 30 | 44 | 54 | 54 |
| dag-100 | stress | 0.0806 | 0.124 | 0.0724 | 0.167 | 0.0903 | 0.109 | 0.205 | 0.0733 | 0.17 | 0.0956 | 0.149 | 0.156 | 0.135 |
| dag-100 | edgeLengthVariation | 0.284 | 0.409 | 0.211 | 0.326 | 0.496 | 0.523 | 0.436 | 0.203 | 0.423 | 0.226 | 0.284 | 0.262 | 0.551 |
| dag-100 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| dag-100 | areaPerNode | 18 | 3.03 | 24.8 | 4.28 | 21.8 | 9.99 | 4.17 | 12.4 | 8.24 | 16.1 | 8.2 | 4.06 | 14.3 |
| dag-100 | angularLoss | 0.444 | 0.522 | 0.462 | 0.518 | 0.407 | 0.414 | 0.54 | 0.393 | 0.545 | 0.407 | 0.498 | 0.527 | 0.423 |
| dag-1000 | time (ms) | 305 | 491 | 46.3 | 1,056 | 110 | 1,049 | 1,480 | 3,406 | 6,189 |  | 19,057 | 900 | 12,739 |
| dag-1000 | longest block (ms) | 20.2 | 20.2 | 13.5 | 1,039 | 13.1 |  |  |  |  |  |  |  |  |
| dag-1000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |  | 1 | 1 | 0 |
| dag-1000 | crossings | 643 | 8,622 | 1,100 | 3,372 | 593 | 2,103 | 8,886 | 1,050 | 1,676 |  | 2,250 | 1,115 | 1,341 |
| dag-1000 | overlaps | 0 | 0 | 0 | 0 | 0 | 961 | 152 | 299 | 0 |  | 640 | 193 | 1,017 |
| dag-1000 | throughNodes | 321 | 3,181 | 691 | 1,728 | 431 | 2,922 | 3,069 | 1,064 | 453 |  | 2,072 | 887 | 2,598 |
| dag-1000 | stress | 0.0519 | 0.104 | 0.0411 | 0.144 | 0.0596 | 0.182 | 0.281 | 0.0349 | 0.816 |  | 0.174 | 0.0559 | 0.12 |
| dag-1000 | edgeLengthVariation | 0.37 | 0.693 | 0.502 | 0.412 | 0.55 | 0.685 | 0.57 | 0.239 | 2.72 |  | 0.331 | 0.266 | 0.711 |
| dag-1000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |  | 0 | 0 | 0 |
| dag-1000 | areaPerNode | 11.4 | 2.53 | 27.1 | 4.12 | 14.5 | 2.98 | 3.74 | 7.1 | 26,617 |  | 4.58 | 2.99 | 6.74 |
| dag-1000 | angularLoss | 0.439 | 0.707 | 0.488 | 0.552 | 0.394 | 0.441 | 0.525 | 0.447 | 0.647 |  | 0.535 | 0.503 | 0.467 |
| grouped-100 | time (ms) | 31.4 | 34.4 | 15.7 | 57.9 | 19.1 | 17.4 | 81.1 | 37.6 | 30.3 | 1,385 | 235 | 38.3 | 80.4 |
| grouped-100 | longest block (ms) | 20.8 | 20.7 | 12.5 | 54.4 | 12.4 |  |  |  |  |  |  |  |  |
| grouped-100 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 1 | 1 | 0 |
| grouped-100 | crossings | 16 | 20 | 15 | 67 | 14 | 15 | 105 | 16 | 59 | 27 | 33 | 31 | 30 |
| grouped-100 | overlaps | 0 | 0 | 0 | 0 | 0 | 23 | 0 | 7 | 0 | 10 | 26 | 3 | 31 |
| grouped-100 | throughNodes | 11 | 26 | 9 | 31 | 11 | 29 | 62 | 13 | 35 | 15 | 18 | 21 | 52 |
| grouped-100 | throughGroups | 113 | 171 | 163 | 228 | 93 | 48 | 427 | 142 | 295 | 141 | 185 | 180 | 95 |
| grouped-100 | stress | 0.0651 | 0.0935 | 0.0492 | 0.185 | 0.0961 | 0.119 | 0.226 | 0.0492 | 0.216 | 0.0518 | 0.163 | 0.0929 | 0.157 |
| grouped-100 | edgeLengthVariation | 0.318 | 0.369 | 0.175 | 0.304 | 0.565 | 0.597 | 0.415 | 0.173 | 0.523 | 0.176 | 0.277 | 0.265 | 0.669 |
| grouped-100 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| grouped-100 | areaPerNode | 23.9 | 4.05 | 20.9 | 4.94 | 31.6 | 12.6 | 3.98 | 17 | 17 | 19.4 | 8.8 | 6.69 | 12.4 |
| grouped-100 | angularLoss | 0.38 | 0.513 | 0.367 | 0.519 | 0.328 | 0.369 | 0.5 | 0.376 | 0.614 | 0.38 | 0.497 | 0.464 | 0.388 |
| grouped-1000 | time (ms) | 319 | 578 | 55.7 | 1,111 | 115 | 1,069 | 1,557 | 6,039 | 10,384 |  | 17,848 | 1,180 | 12,311 |
| grouped-1000 | longest block (ms) | 20.3 | 20.8 | 13.2 | 1,099 | 13.2 |  |  |  |  |  |  |  |  |
| grouped-1000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |  | 1 | 1 | 0 |
| grouped-1000 | crossings | 3,524 | 47,376 | 7,908 | 5,907 | 3,120 | 3,642 | 8,459 | 5,301 | 4,609 |  | 6,217 | 4,382 | 2,675 |
| grouped-1000 | overlaps | 0 | 0 | 0 | 0 | 0 | 1,569 | 119 | 906 | 0 |  | 1,243 | 1,043 | 1,363 |
| grouped-1000 | throughNodes | 1,256 | 8,067 | 2,345 | 2,358 | 1,415 | 4,312 | 2,927 | 4,194 | 1,048 |  | 5,229 | 3,945 | 3,842 |
| grouped-1000 | throughGroups | 13,066 | 48,422 | 21,661 | 18,542 | 12,092 | 14,936 | 27,717 | 18,412 | 13,973 |  | 21,657 | 16,336 | 10,963 |
| grouped-1000 | stress | 0.144 | 0.247 | 0.161 | 0.175 | 0.146 | 0.163 | 0.208 | 0.128 | 0.478 |  | 0.188 | 0.171 | 0.152 |
| grouped-1000 | edgeLengthVariation | 0.523 | 0.681 | 0.587 | 0.49 | 0.681 | 0.749 | 0.64 | 0.315 | 1.76 |  | 0.35 | 0.364 | 0.795 |
| grouped-1000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |  | 0 | 0 | 0 |
| grouped-1000 | areaPerNode | 7.1 | 3.01 | 56.6 | 4.72 | 7.82 | 1.98 | 3.67 | 4.04 | 844 |  | 2.57 | 1.83 | 3.91 |
| grouped-1000 | angularLoss | 0.446 | 0.727 | 0.554 | 0.5 | 0.419 | 0.414 | 0.486 | 0.454 | 0.558 |  | 0.49 | 0.5 | 0.437 |
| scale-free-100 | time (ms) | 35.8 | 36.7 | 15.5 | 62.3 | 19.9 | 19.2 | 81.2 | 70.3 | 40.4 | 1,444 | 249 | 94.9 | 90.3 |
| scale-free-100 | longest block (ms) | 20.5 | 20.6 | 12.6 | 60.6 | 12.7 |  |  |  |  |  |  |  |  |
| scale-free-100 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 1 | 1 | 0 |
| scale-free-100 | crossings | 421 | 456 | 561 | 519 | 413 | 367 | 750 | 558 | 593 | 765 | 597 | 488 | 428 |
| scale-free-100 | overlaps | 0 | 0 | 0 | 0 | 0 | 15 | 13 | 4 | 0 | 6 | 23 | 17 | 17 |
| scale-free-100 | throughNodes | 96 | 171 | 116 | 168 | 129 | 116 | 230 | 108 | 139 | 164 | 208 | 201 | 145 |
| scale-free-100 | stress | 0.131 | 0.145 | 0.116 | 0.148 | 0.139 | 0.143 | 0.158 | 0.113 | 0.177 | 0.136 | 0.138 | 0.135 | 0.149 |
| scale-free-100 | edgeLengthVariation | 0.362 | 0.421 | 0.313 | 0.316 | 0.433 | 0.496 | 0.294 | 0.281 | 0.43 | 0.288 | 0.255 | 0.237 | 0.463 |
| scale-free-100 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| scale-free-100 | areaPerNode | 10.9 | 3.09 | 9.24 | 4.2 | 5.53 | 7.86 | 5.4 | 11 | 10.2 | 9.85 | 3.74 | 3.05 | 7.46 |
| scale-free-100 | angularLoss | 0.556 | 0.593 | 0.623 | 0.544 | 0.518 | 0.553 | 0.611 | 0.625 | 0.6 | 0.645 | 0.632 | 0.61 | 0.536 |
| scale-free-1000 | time (ms) | 311 | 474 | 59.9 | 1,022 | 131 | 1,164 | 1,360 | 6,521 | 18,064 |  | 21,899 | 14,206 | 18,181 |
| scale-free-1000 | longest block (ms) | 20.2 | 20.3 | 13.2 | 993 | 13.2 |  |  |  |  |  |  |  |  |
| scale-free-1000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |  | 1 | 1 | 0 |
| scale-free-1000 | crossings | 61,813 | 155,380 | 223,256 | 63,564 | 162,962 | 59,700 | 66,844 | 95,932 | 71,534 |  | 81,637 | 102,483 | 58,245 |
| scale-free-1000 | overlaps | 0 | 0 | 0 | 0 | 0 | 2,685 | 199 | 1,256 | 0 |  | 3,047 | 2,298 | 2,632 |
| scale-free-1000 | throughNodes | 4,614 | 13,467 | 10,900 | 8,101 | 11,350 | 17,994 | 9,498 | 16,829 | 5,339 |  | 25,068 | 31,175 | 18,101 |
| scale-free-1000 | stress | 0.181 | 0.205 | 0.197 | 0.19 | 0.213 | 0.183 | 0.19 | 0.155 | 0.775 |  | 0.182 | 0.189 | 0.185 |
| scale-free-1000 | edgeLengthVariation | 0.491 | 0.588 | 0.522 | 0.477 | 0.526 | 0.522 | 0.471 | 0.453 | 2.5 |  | 0.288 | 0.356 | 0.524 |
| scale-free-1000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |  | 0 | 0 | 0 |
| scale-free-1000 | areaPerNode | 14.4 | 3.13 | 9.47 | 4.32 | 6.29 | 1.04 | 3.74 | 1.93 | 9,810 |  | 0.943 | 1.03 | 1.09 |
| scale-free-1000 | angularLoss | 0.496 | 0.649 | 0.738 | 0.499 | 0.707 | 0.519 | 0.515 | 0.702 | 0.721 |  | 0.659 | 0.689 | 0.518 |
| grid-100 | time (ms) | 36.2 | 39.7 | 16.3 | 56.7 | 19.3 | 18.3 | 74.7 | 33.9 | 25.3 | 1,409 | 187 | 26.8 | 83.6 |
| grid-100 | longest block (ms) | 20.6 | 20.7 | 12.5 | 60.7 | 12.4 |  |  |  |  |  |  |  |  |
| grid-100 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 1 | 1 | 0 |
| grid-100 | crossings | 0 | 0 | 0 | 113 | 0 | 0 | 212 | 0 | 0 | 0 | 87 | 0 | 0 |
| grid-100 | overlaps | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 0 |
| grid-100 | throughNodes | 0 | 0 | 0 | 31 | 0 | 0 | 95 | 0 | 0 | 0 | 10 | 0 | 0 |
| grid-100 | stress | 0.0192 | 0.0258 | 0.0164 | 0.164 | 0.0263 | 0.0251 | 0.224 | 0.0164 | 0.0374 | 0.0165 | 0.119 | 0.0166 | 0.0471 |
| grid-100 | edgeLengthVariation | 0.0843 | 0.115 | 0.0161 | 0.26 | 0.224 | 0.215 | 0.33 | 0.0134 | 0.22 | 0.0161 | 0.187 | 0.0154 | 0.34 |
| grid-100 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| grid-100 | areaPerNode | 27.8 | 3.69 | 21.9 | 5.58 | 10.9 | 34.5 | 6.22 | 36.9 | 8.59 | 60.3 | 7.9 | 10.6 | 33.8 |
| grid-100 | angularLoss | 0.18 | 0.349 | 0.108 | 0.64 | 0.205 | 0.188 | 0.661 | 0.106 | 0.333 | 0.115 | 0.406 | 0.12 | 0.24 |
| grid-1000 | time (ms) | 266 | 323 | 29.7 | 853 | 99.3 | 996 | 1,351 | 1,221 | 2,356 |  | 15,804 | 237 | 14,761 |
| grid-1000 | longest block (ms) | 20.3 | 20.3 | 13 | 865 | 13.1 |  |  |  |  |  |  |  |  |
| grid-1000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |  | 1 | 1 | 0 |
| grid-1000 | crossings | 0 | 3 | 0 | 3,752 | 0 | 2,240 | 9,151 | 0 | 812 |  | 2,883 | 0 | 901 |
| grid-1000 | overlaps | 0 | 0 | 0 | 0 | 0 | 69 | 64 | 0 | 0 |  | 126 | 0 | 146 |
| grid-1000 | throughNodes | 0 | 9 | 0 | 1,060 | 0 | 629 | 2,176 | 0 | 105 |  | 1,118 | 0 | 466 |
| grid-1000 | stress | 0.017 | 0.0212 | 0.0135 | 0.24 | 0.0198 | 0.21 | 0.334 | 0.0121 | 0.924 |  | 0.202 | 0.018 | 0.114 |
| grid-1000 | edgeLengthVariation | 0.0859 | 0.189 | 0.103 | 0.372 | 0.16 | 0.526 | 0.436 | 0.0123 | 3.14 |  | 0.227 | 0.0908 | 0.494 |
| grid-1000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |  | 0 | 0 | 0 |
| grid-1000 | areaPerNode | 29.6 | 3.42 | 25.8 | 5.83 | 10.4 | 12.5 | 8.45 | 69.8 | 80,399 |  | 5.02 | 19.6 | 27 |
| grid-1000 | angularLoss | 0.157 | 0.485 | 0.308 | 0.562 | 0.186 | 0.429 | 0.584 | 0.0485 | 0.697 |  | 0.518 | 0.2 | 0.311 |
| dense-100 | time (ms) | 33.9 | 39.4 | 16.6 | 64.1 | 24.3 | 24 | 86 | 112 | 86.3 | 1,551 | 295 | 854 | 119 |
| dense-100 | longest block (ms) | 20.5 | 21 | 12.5 | 63.6 | 12.7 |  |  |  |  |  |  |  |  |
| dense-100 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 1 | 1 | 0 |
| dense-100 | crossings | 60,438 | 61,085 | 71,121 | 67,845 | 68,605 | 60,661 | 83,905 | 66,700 | 73,423 | 73,529 | 62,381 | 68,696 | 60,459 |
| dense-100 | overlaps | 0 | 0 | 0 | 0 | 0 | 57 | 6 | 57 | 0 | 60 | 258 | 199 | 52 |
| dense-100 | throughNodes | 1,570 | 2,648 | 1,790 | 2,270 | 2,088 | 2,934 | 3,619 | 2,807 | 1,977 | 3,301 | 6,401 | 8,324 | 2,936 |
| dense-100 | stress | 0.193 | 0.195 | 0.211 | 0.208 | 0.207 | 0.195 | 0.224 | 0.19 | 0.22 | 0.199 | 0.192 | 0.199 | 0.198 |
| dense-100 | edgeLengthVariation | 0.478 | 0.48 | 0.463 | 0.452 | 0.467 | 0.47 | 0.44 | 0.419 | 0.471 | 0.419 | 0.405 | 0.392 | 0.481 |
| dense-100 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| dense-100 | areaPerNode | 5.71 | 2.61 | 6.33 | 3.71 | 4.82 | 2.12 | 1.85 | 2.6 | 5.2 | 2.51 | 0.929 | 1.01 | 2.2 |
| dense-100 | angularLoss | 0.957 | 0.979 | 0.963 | 0.95 | 0.958 | 0.966 | 0.966 | 0.965 | 0.968 | 0.962 | 0.971 | 0.964 | 0.959 |
| dense-1000 | time (ms) | 353 | 522 | 61.8 | 1,220 | 163 | 1,135 | 1,652 | 5,722 | 21,115 |  | 25,063 | 45,491 | 18,982 |
| dense-1000 | longest block (ms) | 20.8 | 20.6 | 13.7 | 1,151 | 13.8 |  |  |  |  |  |  |  |  |
| dense-1000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |  | 1 | 1 | 0 |
| dense-1000 | crossings | 5,737,530 | 9,205,800 | 9,808,680 | 6,085,980 | 8,815,440 | 5,616,440 | 6,762,060 | 6,611,440 | 5,755,540 |  | 6,433,050 | 8,320,330 | 5,598,360 |
| dense-1000 | overlaps | 0 | 0 | 0 | 0 | 0 | 10,003 | 774 | 4,760 | 0 |  | 14,178 | 10,778 | 9,785 |
| dense-1000 | throughNodes | 64,684 | 106,694 | 76,898 | 92,192 | 90,242 | 367,526 | 124,644 | 246,166 | 42,532 |  | 494,876 | 618,446 | 363,992 |
| dense-1000 | stress | 0.213 | 0.231 | 0.242 | 0.22 | 0.241 | 0.211 | 0.216 | 0.207 | 0.88 |  | 0.214 | 0.226 | 0.212 |
| dense-1000 | edgeLengthVariation | 0.507 | 0.488 | 0.485 | 0.489 | 0.493 | 0.52 | 0.493 | 0.49 | 3.19 |  | 0.407 | 0.456 | 0.52 |
| dense-1000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |  | 0 | 0 | 0 |
| dense-1000 | areaPerNode | 6.37 | 3.21 | 8.76 | 3.35 | 5.9 | 0.288 | 1.76 | 0.567 | 1,455,540 |  | 0.23 | 0.289 | 0.314 |
| dense-1000 | angularLoss | 0.96 | 0.968 | 0.968 | 0.958 | 0.967 | 0.96 | 0.961 | 0.965 | 0.971 |  | 0.976 | 0.973 | 0.957 |
| clustered-100 | time (ms) | 38.8 | 39.4 | 18.6 | 63.9 | 20.7 | 19.3 | 83.6 | 47.9 | 30.9 | 1,496 | 264 | 78 | 97 |
| clustered-100 | longest block (ms) | 24.6 | 22.4 | 12.6 | 68.1 | 12.5 |  |  |  |  |  |  |  |  |
| clustered-100 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 1 | 1 | 0 |
| clustered-100 | crossings | 96 | 102 | 141 | 197 | 95 | 107 | 192 | 140 | 165 | 150 | 160 | 199 | 113 |
| clustered-100 | overlaps | 0 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 | 0 | 0 | 0 | 0 |
| clustered-100 | throughNodes | 25 | 53 | 38 | 56 | 44 | 29 | 75 | 25 | 49 | 29 | 39 | 62 | 38 |
| clustered-100 | stress | 0.0478 | 0.0574 | 0.0345 | 0.196 | 0.0591 | 0.105 | 0.145 | 0.0343 | 0.096 | 0.0402 | 0.0829 | 0.0564 | 0.195 |
| clustered-100 | edgeLengthVariation | 0.27 | 0.347 | 0.221 | 0.277 | 0.398 | 0.476 | 0.266 | 0.217 | 0.387 | 0.235 | 0.251 | 0.186 | 0.721 |
| clustered-100 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| clustered-100 | areaPerNode | 42.6 | 5.11 | 20 | 5.31 | 14.9 | 38.4 | 7.76 | 44.8 | 9.33 | 40.5 | 9.45 | 8.32 | 54.2 |
| clustered-100 | angularLoss | 0.593 | 0.615 | 0.63 | 0.657 | 0.611 | 0.631 | 0.661 | 0.628 | 0.657 | 0.638 | 0.642 | 0.654 | 0.645 |
| clustered-1000 | time (ms) | 373 | 462 | 46.3 | 1,202 | 118 | 1,115 | 1,739 | 3,001 | 2,415 |  | 20,558 | 1,009 | 15,486 |
| clustered-1000 | longest block (ms) | 20.3 | 21 | 16.3 | 1,116 | 15.7 |  |  |  |  |  |  |  |  |
| clustered-1000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |  | 1 | 1 | 0 |
| clustered-1000 | crossings | 1,696 | 1,898 | 4,130 | 5,094 | 1,668 | 2,353 | 6,748 | 3,329 | 4,155 |  | 3,581 | 2,613 | 1,726 |
| clustered-1000 | overlaps | 0 | 0 | 0 | 0 | 0 | 93 | 81 | 57 | 0 |  | 192 | 16 | 373 |
| clustered-1000 | throughNodes | 375 | 863 | 968 | 1,392 | 663 | 834 | 1,757 | 838 | 1,462 |  | 1,389 | 848 | 1,336 |
| clustered-1000 | stress | 0.0485 | 0.0537 | 0.043 | 0.262 | 0.0497 | 0.279 | 0.305 | 0.0366 | 0.894 |  | 0.198 | 0.0466 | 0.17 |
| clustered-1000 | edgeLengthVariation | 0.432 | 0.434 | 0.542 | 0.544 | 0.606 | 0.956 | 0.681 | 0.309 | 2.74 |  | 0.324 | 0.237 | 1.09 |
| clustered-1000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |  | 0 | 0 | 0 |
| clustered-1000 | areaPerNode | 34.9 | 3.94 | 21.4 | 5.47 | 14.5 | 18.2 | 8.23 | 26.2 | 24,688 |  | 4 | 6.38 | 48.6 |
| clustered-1000 | angularLoss | 0.63 | 0.648 | 0.712 | 0.681 | 0.623 | 0.645 | 0.685 | 0.694 | 0.854 |  | 0.698 | 0.667 | 0.678 |
| components-100 | time (ms) | 36.1 | 28.7 | 5.16 | 56.3 | 7.18 | 19 | 73.9 | 21.9 | 31.8 | 288 | 86.6 | 49 | 88.5 |
| components-100 | longest block (ms) | 20.4 | 20.5 | 2.68 | 67.2 | 6.46 |  |  |  |  |  |  |  |  |
| components-100 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 1 | 1 | 0 |
| components-100 | crossings | 2 | 2 | 4 | 21 | 2 | 2 | 30 | 5 | 2 | 10 | 5 | 20 | 2 |
| components-100 | overlaps | 0 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 | 0 | 0 | 0 | 0 |
| components-100 | throughNodes | 1 | 2 | 1 | 8 | 2 | 0 | 17 | 1 | 2 | 1 | 0 | 3 | 2 |
| components-100 | stress | 0.0484 | 0.0529 | 0.0317 | 0.138 | 0.1 | 0.109 | 0.0783 | 0.0333 | 0.241 | 0.05 | 0.0495 | 0.068 | 0.167 |
| components-100 | edgeLengthVariation | 0.216 | 0.185 | 0.124 | 0.17 | 0.474 | 0.497 | 0.211 | 0.129 | 0.484 | 0.135 | 0.123 | 0.105 | 0.614 |
| components-100 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| components-100 | areaPerNode | 77.4 | 8.29 | 59.5 | 5.54 | 41.7 | 114 | 8.63 | 47.2 | 49.3 | 59.6 | 16.5 | 11.3 | 257 |
| components-100 | angularLoss | 0.341 | 0.424 | 0.327 | 0.522 | 0.315 | 0.31 | 0.457 | 0.335 | 0.392 | 0.373 | 0.373 | 0.472 | 0.369 |
| components-1000 | time (ms) | 601 | 678 | 206 | 967 | 284 | 965 | 1,401 | 981 | 493 |  | 5,241 | 740 | 10,992 |
| components-1000 | longest block (ms) | 65.6 | 51.5 | 13.9 | 989 | 14.3 |  |  |  |  |  |  |  |  |
| components-1000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |  | 1 | 1 | 0 |
| components-1000 | crossings | 549 | 710 | 806 | 1,056 | 505 | 629 | 1,169 | 840 | 942 |  | 912 | 1,252 | 487 |
| components-1000 | overlaps | 0 | 0 | 0 | 0 | 0 | 14 | 26 | 30 | 0 |  | 66 | 53 | 154 |
| components-1000 | throughNodes | 122 | 311 | 301 | 347 | 184 | 141 | 429 | 258 | 274 |  | 442 | 655 | 302 |
| components-1000 | stress | 0.124 | 0.132 | 0.0989 | 0.154 | 0.138 | 0.168 | 0.157 | 0.0989 | 0.387 |  | 0.123 | 0.141 | 0.168 |
| components-1000 | edgeLengthVariation | 0.558 | 0.574 | 0.249 | 0.439 | 0.931 | 1.03 | 0.523 | 0.228 | 1.19 |  | 0.292 | 0.264 | 1.19 |
| components-1000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |  | 0 | 0 | 0 |
| components-1000 | areaPerNode | 41.3 | 4.84 | 42.4 | 5.81 | 17.7 | 47.6 | 9.33 | 26.1 | 57.2 |  | 11.5 | 5.43 | 942 |
| components-1000 | angularLoss | 0.383 | 0.46 | 0.384 | 0.494 | 0.384 | 0.385 | 0.448 | 0.393 | 0.479 |  | 0.436 | 0.517 | 0.454 |
| clustered-10000 | time (ms) | 459 | 1,475 | 546 | 21,160 | 1,427 | 18,263 | 29,126 |  |  |  |  |  |  |
| clustered-10000 | longest block (ms) | 22.4 | 23 | 27.6 | 17,867 | 24.9 |  |  |  |  |  |  |  |  |
| clustered-10000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| clustered-10000 | crossings | 27,642 | 30,663 | 78,881 | 180,026 | 24,383 | 150,162 | 319,937 |  |  |  |  |  |  |
| clustered-10000 | overlaps | 0 | 0 | 0 | 0 | 0 | 12,879 | 702 |  |  |  |  |  |  |
| clustered-10000 | throughNodes | 6,785 | 12,559 | 15,965 | 33,377 | 11,081 | 68,478 | 43,530 |  |  |  |  |  |  |
| clustered-10000 | stress | 0.0799 | 0.0851 | 0.0187 | 0.636 | 0.261 | 0.683 | 0.706 |  |  |  |  |  |  |
| clustered-10000 | edgeLengthVariation | 0.654 | 0.492 | 1.05 | 0.913 | 0.855 | 1.22 | 1.04 |  |  |  |  |  |  |
| clustered-10000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| clustered-10000 | areaPerNode | 79.1 | 8.07 | 89.6 | 5.86 | 11.6 | 3.15 | 9.01 |  |  |  |  |  |  |
| clustered-10000 | angularLoss | 0.692 | 0.695 | 0.749 | 0.701 | 0.702 | 0.711 | 0.708 |  |  |  |  |  |  |
| scale-free-10000 | time (ms) | 428 | 11,215 | 1,446 | 24,070 | 2,455 | 19,353 | 26,126 |  |  |  |  |  |  |
| scale-free-10000 | longest block (ms) | 23.2 | 23.8 | 129 | 23,176 | 66.8 |  |  |  |  |  |  |  |  |
| scale-free-10000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| scale-free-10000 | crossings | 7,286,600 | 22,966,800 | 35,855,600 | 6,598,860 | 27,207,600 | 6,416,230 | 6,509,170 |  |  |  |  |  |  |
| scale-free-10000 | overlaps | 0 | 0 | 0 | 0 | 0 | 293,413 | 2,315 |  |  |  |  |  |  |
| scale-free-10000 | throughNodes | 205,868 | 549,844 | 450,290 | 296,530 | 460,185 | 2,163,010 | 328,744 |  |  |  |  |  |  |
| scale-free-10000 | stress | 0.198 | 0.212 | 0.212 | 0.188 | 0.228 | 0.183 | 0.18 |  |  |  |  |  |  |
| scale-free-10000 | edgeLengthVariation | 0.555 | 0.564 | 0.5 | 0.52 | 0.509 | 0.532 | 0.525 |  |  |  |  |  |  |
| scale-free-10000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| scale-free-10000 | areaPerNode | 12.2 | 3.41 | 13.9 | 4.96 | 9.84 | 0.115 | 4.16 |  |  |  |  |  |  |
| scale-free-10000 | angularLoss | 0.51 | 0.706 | 0.759 | 0.493 | 0.743 | 0.521 | 0.496 |  |  |  |  |  |  |
| grid-10000 | time (ms) | 363 | 1,077 | 336 | 12,995 | 1,420 | 18,542 | 25,847 |  |  |  |  |  |  |
| grid-10000 | longest block (ms) | 21.8 | 21.9 | 23 | 12,687 | 26.6 |  |  |  |  |  |  |  |  |
| grid-10000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| grid-10000 | crossings | 63 | 78 | 0 | 71,085 | 0 | 273,754 | 1,064,550 |  |  |  |  |  |  |
| grid-10000 | overlaps | 0 | 0 | 0 | 0 | 0 | 16,203 | 823 |  |  |  |  |  |  |
| grid-10000 | throughNodes | 63 | 67 | 0 | 17,947 | 0 | 111,268 | 86,621 |  |  |  |  |  |  |
| grid-10000 | stress | 0.018 | 0.0178 | 0.0123 | 0.354 | 0.0222 | 0.485 | 0.513 |  |  |  |  |  |  |
| grid-10000 | edgeLengthVariation | 0.173 | 0.162 | 0.113 | 0.518 | 0.147 | 0.538 | 0.564 |  |  |  |  |  |  |
| grid-10000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 |  |  |  |  |  |  |
| grid-10000 | areaPerNode | 46.4 | 4.25 | 22.5 | 5.83 | 9.83 | 1.52 | 8.71 |  |  |  |  |  |  |
| grid-10000 | angularLoss | 0.249 | 0.25 | 0.278 | 0.45 | 0.188 | 0.576 | 0.658 |  |  |  |  |  |  |
| scale-free-100000 | time (ms) | 3,420 |  |  |  |  |  |  |  |  |  |  |  |  |
| scale-free-100000 | longest block (ms) | 65.1 |  |  |  |  |  |  |  |  |  |  |  |  |
| scale-free-100000 | not repeatable | 0 |  |  |  |  |  |  |  |  |  |  |  |  |
| scale-free-100000 | crossings | 741,042,000 |  |  |  |  |  |  |  |  |  |  |  |  |
| scale-free-100000 | overlaps | 492 |  |  |  |  |  |  |  |  |  |  |  |  |
| scale-free-100000 | throughNodes | 7,873,260 |  |  |  |  |  |  |  |  |  |  |  |  |
| scale-free-100000 | stress | 0.201 |  |  |  |  |  |  |  |  |  |  |  |  |
| scale-free-100000 | edgeLengthVariation | 0.608 |  |  |  |  |  |  |  |  |  |  |  |  |
| scale-free-100000 | bendsPerEdge | 0 |  |  |  |  |  |  |  |  |  |  |  |  |
| scale-free-100000 | areaPerNode | 8.6 |  |  |  |  |  |  |  |  |  |  |  |  |
| scale-free-100000 | angularLoss | 0.521 |  |  |  |  |  |  |  |  |  |  |  |  |
| clustered-100000 | time (ms) | 4,154 |  | 9,504 |  | 22,062 |  |  |  |  |  |  |  |  |
| clustered-100000 | longest block (ms) | 50.9 |  | 279 |  | 297 |  |  |  |  |  |  |  |  |
| clustered-100000 | not repeatable | 0 |  | 0 |  | 0 |  |  |  |  |  |  |  |  |
| clustered-100000 | crossings | 340,777 |  | 912,210 |  | 322,919 |  |  |  |  |  |  |  |  |
| clustered-100000 | overlaps | 0 |  | 0 |  | 0 |  |  |  |  |  |  |  |  |
| clustered-100000 | throughNodes | 83,826 |  | 168,114 |  | 155,114 |  |  |  |  |  |  |  |  |
| clustered-100000 | stress | 0.181 |  | 0.0099 |  | 0.602 |  |  |  |  |  |  |  |  |
| clustered-100000 | edgeLengthVariation | 0.784 |  | 1.34 |  | 0.956 |  |  |  |  |  |  |  |  |
| clustered-100000 | bendsPerEdge | 0 |  | 0 |  | 0 |  |  |  |  |  |  |  |  |
| clustered-100000 | areaPerNode | 559 |  | 1,919 |  | 16.5 |  |  |  |  |  |  |  |  |
| clustered-100000 | angularLoss | 0.709 |  | 0.76 |  | 0.725 |  |  |  |  |  |  |  |  |
| real-hono-imports | time (ms) | 85.1 | 110 | 47 | 179 | 66.7 | 46.9 | 204 | 186 | 123 | 4,598 | 641 | 206 | 1,011 |
| real-hono-imports | longest block (ms) | 21.5 | 21.2 | 13.1 | 156 | 13 |  |  |  |  |  |  |  |  |
| real-hono-imports | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 1 | 1 | 0 |
| real-hono-imports | crossings | 1,890 | 2,959 | 2,207 | 2,866 | 1,815 | 1,761 | 3,468 | 2,740 | 2,685 | 3,136 | 2,476 | 2,771 | 1,683 |
| real-hono-imports | overlaps | 0 | 0 | 0 | 0 | 0 | 144 | 0 | 158 | 0 | 139 | 140 | 153 | 157 |
| real-hono-imports | throughNodes | 339 | 573 | 450 | 585 | 392 | 780 | 562 | 1,197 | 336 | 1,268 | 1,084 | 1,124 | 979 |
| real-hono-imports | stress | 0.118 | 0.159 | 0.0971 | 0.138 | 0.128 | 0.135 | 0.165 | 0.096 | 0.151 | 0.103 | 0.149 | 0.135 | 0.203 |
| real-hono-imports | edgeLengthVariation | 0.477 | 0.562 | 0.371 | 0.44 | 0.571 | 0.588 | 0.521 | 0.37 | 0.503 | 0.381 | 0.412 | 0.393 | 0.72 |
| real-hono-imports | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| real-hono-imports | areaPerNode | 8.21 | 3.1 | 8.42 | 4.43 | 10.8 | 4.58 | 4.06 | 3.06 | 11.6 | 3.38 | 2.8 | 2.32 | 6.11 |
| real-hono-imports | angularLoss | 0.767 | 0.809 | 0.8 | 0.797 | 0.748 | 0.762 | 0.79 | 0.846 | 0.834 | 0.833 | 0.847 | 0.845 | 0.755 |
| real-adventureworks | time (ms) | 23.8 | 34.8 | 10.4 | 51.2 | 15.8 | 9.38 | 66.2 | 31.9 | 34.1 | 906 | 133 | 60.1 | 43.9 |
| real-adventureworks | longest block (ms) | 20.4 | 21.1 | 10.5 | 59.3 | 10 |  |  |  |  |  |  |  |  |
| real-adventureworks | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 1 | 1 | 0 |
| real-adventureworks | crossings | 14 | 21 | 25 | 45 | 14 | 16 | 93 | 25 | 35 | 57 | 32 | 39 | 19 |
| real-adventureworks | overlaps | 0 | 0 | 0 | 0 | 0 | 16 | 0 | 11 | 0 | 10 | 14 | 0 | 21 |
| real-adventureworks | throughNodes | 10 | 26 | 15 | 22 | 16 | 24 | 52 | 21 | 16 | 44 | 32 | 21 | 39 |
| real-adventureworks | stress | 0.0683 | 0.119 | 0.0553 | 0.119 | 0.0756 | 0.0878 | 0.222 | 0.0564 | 0.137 | 0.0785 | 0.127 | 0.105 | 0.108 |
| real-adventureworks | edgeLengthVariation | 0.285 | 0.453 | 0.211 | 0.358 | 0.481 | 0.498 | 0.506 | 0.209 | 0.416 | 0.235 | 0.298 | 0.286 | 0.57 |
| real-adventureworks | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| real-adventureworks | areaPerNode | 13.9 | 2.93 | 12.3 | 4.99 | 21.5 | 10 | 4.06 | 8.22 | 10.2 | 10.4 | 6.73 | 4.39 | 14.3 |
| real-adventureworks | angularLoss | 0.426 | 0.546 | 0.413 | 0.539 | 0.418 | 0.375 | 0.504 | 0.457 | 0.521 | 0.447 | 0.439 | 0.464 | 0.403 |
| real-cra-packages | time (ms) | 27.1 | 29.9 | 6.15 | 55.2 | 14.9 | 9.8 | 69.3 | 23 | 43.7 | 1,102 | 126 | 46.3 | 46.2 |
| real-cra-packages | longest block (ms) | 20.2 | 20.5 | 6.1 | 45.8 | 8.85 |  |  |  |  |  |  |  |  |
| real-cra-packages | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 1 | 1 | 0 |
| real-cra-packages | crossings | 26 | 30 | 39 | 63 | 22 | 17 | 77 | 32 | 33 | 27 | 36 | 37 | 26 |
| real-cra-packages | overlaps | 0 | 0 | 0 | 0 | 0 | 19 | 0 | 8 | 0 | 8 | 18 | 4 | 25 |
| real-cra-packages | throughNodes | 15 | 22 | 20 | 36 | 14 | 24 | 38 | 22 | 15 | 32 | 34 | 25 | 50 |
| real-cra-packages | stress | 0.104 | 0.112 | 0.0692 | 0.148 | 0.107 | 0.114 | 0.202 | 0.0711 | 0.131 | 0.0764 | 0.139 | 0.127 | 0.146 |
| real-cra-packages | edgeLengthVariation | 0.375 | 0.408 | 0.222 | 0.367 | 0.624 | 0.636 | 0.505 | 0.243 | 0.446 | 0.231 | 0.297 | 0.315 | 0.737 |
| real-cra-packages | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| real-cra-packages | areaPerNode | 12.9 | 3.2 | 10.6 | 4.37 | 20.1 | 8.61 | 4.1 | 9.58 | 13 | 9.19 | 5.66 | 3.84 | 11 |
| real-cra-packages | angularLoss | 0.516 | 0.636 | 0.506 | 0.599 | 0.505 | 0.48 | 0.585 | 0.512 | 0.58 | 0.515 | 0.539 | 0.566 | 0.515 |
| real-graphspotlight-files | time (ms) | 275 | 326 | 220 | 364 | 239 | 193 | 480 | 799 | 414 | 17,329 | 2,692 | 1,690 | 3,766 |
| real-graphspotlight-files | longest block (ms) | 22 | 21.1 | 13.8 | 355 | 14.4 |  |  |  |  |  |  |  |  |
| real-graphspotlight-files | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 1 | 1 | 0 |
| real-graphspotlight-files | crossings | 14,311 | 32,045 | 60,291 | 21,291 | 15,908 | 15,371 | 17,423 | 27,962 | 18,575 | 37,589 | 22,226 | 28,023 | 13,497 |
| real-graphspotlight-files | overlaps | 0 | 0 | 0 | 0 | 0 | 212 | 43 | 494 | 0 | 395 | 475 | 415 | 273 |
| real-graphspotlight-files | throughNodes | 1,162 | 3,187 | 2,966 | 2,362 | 1,838 | 2,167 | 2,280 | 4,707 | 1,732 | 5,228 | 5,076 | 5,932 | 2,560 |
| real-graphspotlight-files | stress | 0.15 | 0.156 | 0.153 | 0.17 | 0.154 | 0.173 | 0.155 | 0.112 | 0.139 | 0.123 | 0.133 | 0.137 | 0.179 |
| real-graphspotlight-files | edgeLengthVariation | 0.669 | 0.629 | 0.525 | 0.588 | 0.631 | 0.836 | 0.612 | 0.439 | 0.567 | 0.45 | 0.492 | 0.464 | 0.863 |
| real-graphspotlight-files | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| real-graphspotlight-files | areaPerNode | 17 | 3.19 | 9.4 | 4.5 | 8.22 | 10.3 | 6.79 | 3.03 | 9.27 | 4.73 | 2.05 | 2.08 | 7.41 |
| real-graphspotlight-files | angularLoss | 0.824 | 0.856 | 0.862 | 0.84 | 0.819 | 0.821 | 0.831 | 0.879 | 0.876 | 0.876 | 0.884 | 0.874 | 0.821 |

## analysis

| Case | Metric | graphspotlight | graphology |
| --- | --- | ---: | ---: |
| components scale-free-1000 | time (ms) | 0.158 | 3.54 |
| components scale-free-10000 | time (ms) | 0.984 | 22.5 |
| components clustered-100000 | time (ms) | 11.4 | 263 |
| pagerank scale-free-1000 | time (ms) | 0.516 | 2.69 |
| pagerank scale-free-1000 | difference | 0.00128 |  |
| pagerank scale-free-10000 | time (ms) | 5.64 | 9.83 |
| pagerank scale-free-10000 | difference | 0.0993 |  |
| pagerank clustered-100000 | time (ms) | 206 | 208 |
| pagerank clustered-100000 | difference | 0.337 |  |
| betweenness scale-free-1000 | time (ms) | 109 | 145 |
| betweenness scale-free-1000 | difference | 1.67e-16 |  |
| communities scale-free-1000 | time (ms) | 23.9 | 5.32 |
| communities scale-free-1000 | modularity loss | 0.466 | 0.477 |
| communities scale-free-10000 | time (ms) | 44.3 | 41.4 |
| communities scale-free-10000 | modularity loss | 0.459 | 0.465 |
| communities clustered-100000 | time (ms) | 305 | 386 |
| communities clustered-100000 | modularity loss | 0.00749 | 0.00765 |
| shortest-path scale-free-1000 | time (ms) | 0.0371 | 0.0156 |
| shortest-path scale-free-10000 | time (ms) | 0.124 | 0.0567 |
| shortest-path clustered-100000 | time (ms) | 0.137 | 0.0392 |

## browser

| Case | Metric | graphspotlight | graphspotlight-webgl | sigma | cytoscape | g6 | react-flow | vis-network | force-graph | cosmos |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | first image (ms) | 32.4 | 270 | 503 | 93.5 | 143 | 132 | 36 | 25.1 | 554 |
| 100 | heap (MB) | 1.57 | 1.61 | 1.87 | 3.19 | 6.84 | 5.34 | 2.34 | 0.943 | 3.67 |
| 100 | pan script (ms) | 0.741 | 0.335 | 0.479 | 0.531 | 2.3 | 0.021 | 0.634 | 0.323 | 1.8 |
| 100 | pan frame p95 (ms) | 16.7 | 33.4 | 16.8 | 16.7 | 16.8 | 16.7 | 16.7 | 16.7 | 33.3 |
| 100 | zoom script (ms) | 0.569 | 0.631 | 0.445 | 1.49 | 1.94 | 0.0117 | 0.4 | 0.362 | 1.53 |
| 100 | zoom frame p95 (ms) | 16.8 | 33.3 | 16.7 | 16.8 | 16.7 | 16.7 | 16.7 | 16.8 | 33.3 |
| 100 | pan-near script (ms) | 0.654 | 0.45 | 0.435 | 0.176 | 1.91 | 0.0105 | 0.581 | 0.26 | 1.26 |
| 100 | pan-near frame p95 (ms) | 16.7 | 16.8 | 16.7 | 16.8 | 16.7 | 16.7 | 16.8 | 16.7 | 16.7 |
| 100 | hover script (ms) | 6.9 | 0.674 | 0.959 | 2.74 | 2.12 |  | 0.62 | 0.257 | 0.963 |
| 100 | hover frame p95 (ms) | 16.7 | 33.3 | 16.8 | 16.8 | 16.7 |  | 16.7 | 16.8 | 16.7 |
| 100 | drag script (ms) | 0.826 | 0.823 | 0.879 | 2.98 | 1.62 | 1.88 | 0.498 | 0.308 | 1.31 |
| 100 | drag frame p95 (ms) | 16.8 | 33.3 | 16.7 | 16.7 | 16.8 | 16.7 | 16.7 | 16.8 | 16.7 |
| 100 | idle work (ms/s) | 0.196 | 0.149 |  |  |  |  |  |  |  |
| 1000 | first image (ms) | 91.3 | 323 | 679 | 475 | 595 | 482 | 134 | 36 | 596 |
| 1000 | heap (MB) | 3.22 | 2.61 | 4.38 | 13.6 | 33.8 | 36.6 | 5.94 | 1.41 | 3.64 |
| 1000 | pan script (ms) | 1.22 | 0.568 | 1.34 | 0.915 | 20.8 | 0.0129 | 4.25 | 1.16 | 2.38 |
| 1000 | pan frame p95 (ms) | 16.7 | 83.4 | 100 | 16.7 | 50 | 33.4 | 16.8 | 16.8 | 83.3 |
| 1000 | zoom script (ms) | 1.3 | 1.08 | 1.17 | 5.09 | 23.9 | 0.016 | 3.38 | 0.983 | 2.32 |
| 1000 | zoom frame p95 (ms) | 33.3 | 100 | 100 | 66.7 | 66.7 | 50 | 49.9 | 16.8 | 99.9 |
| 1000 | pan-near script (ms) | 1.32 | 0.574 | 0.745 | 0.338 | 21.7 | 0.00953 | 2.99 | 0.836 | 1.88 |
| 1000 | pan-near frame p95 (ms) | 33.3 | 117 | 100 | 16.7 | 50.1 | 33.4 | 33.4 | 16.8 | 100 |
| 1000 | hover script (ms) | 1.08 | 0.884 | 1.58 | 22.4 | 21.1 |  | 5.08 | 0.967 | 1.88 |
| 1000 | hover frame p95 (ms) | 16.8 | 100 | 100 | 50.1 | 50 |  | 33.4 | 16.8 | 83.3 |
| 1000 | drag script (ms) | 2.11 | 1.3 | 4 | 18.4 | 19.9 | 4.35 | 4.18 | 1.16 | 1.6 |
| 1000 | drag frame p95 (ms) | 16.8 | 100 | 100 | 33.4 | 50 | 33.4 | 16.7 | 16.7 | 83.3 |
| 1000 | idle work (ms/s) | 2.17 | 0.0815 |  |  |  |  |  |  |  |
| 10000 | first image (ms) | 414 |  |  | 2,688 |  | 5,741 | 624 | 88.8 | 450 |
| 10000 | heap (MB) | 18.9 |  |  | 114 |  | 345 | 40.6 | 5.43 | 4.04 |
| 10000 | pan script (ms) | 11.8 |  |  | 81.6 |  | 0.0217 | 40.1 | 13.8 | 1.56 |
| 10000 | pan frame p95 (ms) | 167 |  |  | 467 |  | 133 | 133 | 367 | 517 |
| 10000 | zoom script (ms) | 9.4 |  |  | 137 |  | 1.38 | 30.6 | 18.4 | 1.04 |
| 10000 | zoom frame p95 (ms) | 317 |  |  | 567 |  | 250 | 200 | 633 | 500 |
| 10000 | pan-near script (ms) | 6.8 |  |  | 205 |  | 0.0186 | 24.6 | 11.6 | 0.892 |
| 10000 | pan-near frame p95 (ms) | 117 |  |  | 450 |  | 117 | 133 | 400 | 283 |
| 10000 | hover script (ms) | 6.42 |  |  | 359 |  |  | 37.5 | 11.9 | 0.93 |
| 10000 | hover frame p95 (ms) | 16.7 |  |  | 467 |  |  | 133 | 383 | 383 |
| 10000 | drag script (ms) | 9.65 |  |  | 386 |  | 25.7 | 38.4 | 12.2 | 0.992 |
| 10000 | drag frame p95 (ms) | 133 |  |  | 533 |  | 217 | 133 | 400 | 383 |
| 10000 | idle work (ms/s) | 0.251 |  |  |  |  |  |  |  |  |

## browser-labels

| Case | Metric | graphspotlight | graphspotlight-webgl |
| --- | --- | ---: | ---: |
| 1000 | first image (ms) | 139 |  |
| 1000 | heap (MB) | 3.95 |  |
| 1000 | pan script (ms) | 2.66 |  |
| 1000 | pan frame p95 (ms) | 16.7 |  |
| 1000 | zoom script (ms) | 2.56 |  |
| 1000 | zoom frame p95 (ms) | 33.3 |  |
| 1000 | pan-near script (ms) | 2.43 |  |
| 1000 | pan-near frame p95 (ms) | 33.4 |  |
| 1000 | hover script (ms) | 2.49 |  |
| 1000 | hover frame p95 (ms) | 16.7 |  |
| 1000 | drag script (ms) | 3.11 |  |
| 1000 | drag frame p95 (ms) | 16.8 |  |
| 10000 | first image (ms) | 436 |  |
| 10000 | heap (MB) | 20.3 |  |
| 10000 | pan script (ms) | 8.94 |  |
| 10000 | pan frame p95 (ms) | 100 |  |
| 10000 | zoom script (ms) | 9.67 |  |
| 10000 | zoom frame p95 (ms) | 183 |  |
| 10000 | pan-near script (ms) | 6.94 |  |
| 10000 | pan-near frame p95 (ms) | 117 |  |
| 10000 | hover script (ms) | 8.45 |  |
| 10000 | hover frame p95 (ms) | 66.7 |  |
| 10000 | drag script (ms) | 10.1 |  |
| 10000 | drag frame p95 (ms) | 66.7 |  |
| 10000 in view | first image (ms) | 388 | 826 |
| 10000 in view | heap (MB) | 10.8 | 12.9 |
| 10000 in view | pan-little script (ms) | 85.6 | 14.1 |
| 10000 in view | pan-little frame p95 (ms) | 117 | 300 |
| 10000 in view | zoom-little script (ms) | 79.7 | 12.1 |
| 10000 in view | zoom-little frame p95 (ms) | 100 | 317 |

## memory

| Case | Metric | graphspotlight | graphspotlight-webgl | sigma | cytoscape | g6 | react-flow | vis-network | force-graph | cosmos |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1000 | first image (ms) | 96.8 | 316 | 680 | 357 | 523 | 572 | 149 | 30.5 | 643 |
| 1000 | heap (MB) | 3.22 | 2.61 | 4.38 | 15.8 | 33.6 | 36.6 | 5.94 | 1.38 | 3.66 |
| 1000 | memory (MB) | 4.28 | 3.87 | 5.41 | 17.7 | 35.3 | 61.4 | 6.51 | 1.69 | 4.87 |
| 5000 | first image (ms) | 225 | 661 | 1,389 | 1,376 | 2,416 | 1,955 | 331 | 51.6 | 431 |
| 5000 | heap (MB) | 10.2 | 6.77 | 15.3 | 58.2 | 149 | 174 | 21.3 | 3.17 | 3.75 |
| 5000 | memory (MB) | 11.4 | 9 | 17.6 | 64.6 | 151 | 292 | 21.9 | 3.71 | 5.92 |

## updates

| Case | Metric | graphspotlight | graphspotlight-react | graphspotlight-vue | react-flow | sigma | cytoscape | g6 | vis-network | force-graph |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1000 | change a node, script (ms) | 2.32 | 3.09 | 2.19 | 2.27 | 2.26 | 20 | 32 | 5.44 | 2.16 |
| 1000 | add 5 nodes, script (ms) | 5.9 | 6.86 | 5.58 | 10.9 | 3.48 | 25.8 | 38.8 | 14.5 | 1.84 |
| 5000 | change a node, script (ms) | 6.54 | 8.34 | 6.64 | 12 | 8.51 | 173 | 232 | 23 | 12 |
| 5000 | add 5 nodes, script (ms) | 18.1 | 20.5 | 17.7 | 61.7 | 12.9 | 191 | 236 | 47.3 | 2.5 |

## cards

| Case | Metric | graphspotlight-react | react-flow | react-flow-visible |
| --- | --- | ---: | ---: | ---: |
| 1000 | pan script (ms) | 2.94 | 0.186 | 0.187 |
| 1000 | pan main thread (ms) | 12.4 | 6.75 | 2.58 |
| 1000 | zoom script (ms) | 4.7 | 0.227 | 7.19 |
| 1000 | zoom main thread (ms) | 24.7 | 9.77 | 16.7 |
| 1000 | change script (ms) | 7.11 | 1.96 | 1.99 |
| 1000 | change main thread (ms) | 25.9 | 13.8 | 4.37 |

## Not measured

- layout-force scale-free-100000 graphspotlight-compact: over 180 s
- layout-force scale-free-100000 graphspotlight-stress: over 180 s
- layout-force scale-free-100000 graphspotlight-force-atlas: over 180 s
- layout-force clustered-100000 graphspotlight-compact: over 180 s
- browser 10000 graphspotlight-webgl: over 180 s
- browser 10000 sigma: over 180 s
- browser 10000 g6: over 180 s
- browser 100000 graphspotlight-webgl: over 180 s
- browser 100000 sigma: over 180 s
- browser 100000 cosmos: over 180 s
