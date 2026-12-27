# Benchmark report

2026-12-27, commit fd6ba289, Node.js v22.24.0, Intel(R) Xeon(R) Processor @ 2.30GHz, 4 cores, linux 6.18.44-fc-v5796 x64.

Lower is better everywhere. Times are medians. "script" is JavaScript time
per frame, which does not depend on the graphics card. "frame p95" does.

## Layout quality index

Against the best other library in each single metric. 1 means as good as
all of them at once.

| Family | Library | Index |
| --- | --- | ---: |
| layered | graphspotlight | 1.1 |
| layered | elk | 1.65 |
| layered | dagre | 2.64 |
| layered | graphviz | 0.679 |
| tree | graphspotlight | 0.957 |
| tree | elk | 1.13 |
| tree | dagre | 0.886 |
| force | graphspotlight | 0.615 |
| force | graphspotlight-stress | 0.644 |
| force | graphspotlight-force | 1.18 |
| force | graphspotlight-force-atlas | 0.632 |
| force | forceatlas2 | 2.15 |
| force | d3-force | 1.63 |
| force | graphviz | 1.08 |
| force | cytoscape | 2.54 |
| force | g6 | 2.5 |

## core

| Case | Metric | graphspotlight | graphology |
| --- | --- | ---: | ---: |
| 1000 | load (ms) | 1.54 | 1.83 |
| 1000 | heap (MB) | 0.643 | 0.685 |
| 1000 | batch of 1,000 (ms) | 0.528 | 0.0645 |
| 1000 | read (µs) | 0.342 | 0.451 |
| 1000 | neighbors (µs) | 4.08 | 1.64 |
| 1000 | move (µs) | 2.76 | 0.49 |
| 1000 | attribute (µs) | 3.17 | 0.425 |
| 1000 | add-node (µs) | 4.7 | 0.375 |
| 1000 | add-edge (µs) | 7.81 | 1.06 |
| 1000 | remove-edge (µs) | 363 | 1.03 |
| 1000 | remove-node (µs) | 454 | 3.25 |
| 10000 | load (ms) | 14.2 | 39.1 |
| 10000 | heap (MB) | 7.07 | 9.5 |
| 10000 | batch of 1,000 (ms) | 3.71 | 0.328 |
| 10000 | read (µs) | 0.499 | 0.367 |
| 10000 | neighbors (µs) | 4.97 | 1.63 |
| 10000 | move (µs) | 10.8 | 0.483 |
| 10000 | attribute (µs) | 10.6 | 0.217 |
| 10000 | add-node (µs) | 24.9 | 0.527 |
| 10000 | add-edge (µs) | 165 | 1.42 |
| 10000 | remove-edge (µs) | 4,130 | 1.55 |
| 10000 | remove-node (µs) | 7,471 | 6.42 |
| 100000 | load (ms) | 228 | 623 |
| 100000 | heap (MB) | 67.8 | 97.3 |
| 100000 | batch of 1,000 (ms) | 48.1 | 0.35 |
| 100000 | read (µs) | 1.16 | 0.492 |
| 100000 | neighbors (µs) | 9.47 | 3.58 |
| 100000 | move (µs) | 326 | 0.635 |
| 100000 | attribute (µs) | 227 | 0.477 |
| 100000 | add-node (µs) | 587 | 0.977 |
| 100000 | add-edge (µs) | 1,397 | 2.42 |
| 100000 | remove-edge (µs) | 107,516 | 3.09 |
| 100000 | remove-node (µs) | 155,086 | 11.4 |
| 1000000 | load (ms) |  | 10,645 |
| 1000000 | heap (MB) |  | 957 |
| 1000000 | batch of 1,000 (ms) |  | 0.811 |
| 1000000 | read (µs) |  | 1.24 |
| 1000000 | neighbors (µs) |  | 6.7 |
| 1000000 | move (µs) |  | 1.5 |
| 1000000 | attribute (µs) |  | 0.914 |
| 1000000 | add-node (µs) |  | 1.57 |
| 1000000 | add-edge (µs) |  | 4.07 |
| 1000000 | remove-edge (µs) |  | 5.42 |
| 1000000 | remove-node (µs) |  | 21.2 |

## layout-layered

| Case | Metric | graphspotlight | elk | dagre | graphviz |
| --- | --- | ---: | ---: | ---: | ---: |
| dag-100 | time (ms) | 40.7 | 63.9 | 37.1 | 15.9 |
| dag-100 | longest block (ms) | 38.4 |  |  |  |
| dag-100 | not repeatable | 0 | 0 | 0 | 0 |
| dag-100 | crossings | 56 | 69 | 81 | 48 |
| dag-100 | overlaps | 0 | 0 | 0 | 0 |
| dag-100 | throughNodes | 0 | 5 | 13 | 0 |
| dag-100 | stress | 0.242 | 0.241 | 0.308 | 0.17 |
| dag-100 | edgeLengthVariation | 0.832 | 0.84 | 0.82 | 0.683 |
| dag-100 | bendsPerEdge | 0.132 | 0.132 | 0.922 | 0.116 |
| dag-100 | areaPerNode | 13.7 | 22.3 | 15.3 | 8.94 |
| dag-100 | angularLoss | 0.455 | 0.492 | 0.458 | 0.418 |
| dag-1000 | time (ms) | 390 | 825 | 5,705 | 292 |
| dag-1000 | longest block (ms) | 366 |  |  |  |
| dag-1000 | not repeatable | 0 | 0 | 0 | 0 |
| dag-1000 | crossings | 1,106 | 1,610 | 2,556 | 1,000 |
| dag-1000 | overlaps | 0 | 0 | 0 | 0 |
| dag-1000 | throughNodes | 0 | 129 | 821 | 0 |
| dag-1000 | stress | 0.263 | 0.167 | 0.413 | 0.116 |
| dag-1000 | edgeLengthVariation | 1.28 | 1.07 | 1.47 | 0.845 |
| dag-1000 | bendsPerEdge | 0.338 | 0.145 | 0.937 | 0.215 |
| dag-1000 | areaPerNode | 25.5 | 89.4 | 38.3 | 7.61 |
| dag-1000 | angularLoss | 0.549 | 0.546 | 0.406 | 0.448 |
| tree-1000 | time (ms) | 410 | 220 | 219 | 128 |
| tree-1000 | longest block (ms) | 457 |  |  |  |
| tree-1000 | not repeatable | 0 | 0 | 0 | 0 |
| tree-1000 | crossings | 0 | 0 | 0 | 0 |
| tree-1000 | overlaps | 0 | 0 | 0 | 0 |
| tree-1000 | throughNodes | 0 | 0 | 21 | 0 |
| tree-1000 | stress | 0.323 | 0.333 | 0.323 | 0.324 |
| tree-1000 | edgeLengthVariation | 3.65 | 3.34 | 3.48 | 3.81 |
| tree-1000 | bendsPerEdge | 0.0601 | 0 | 0.896 | 0.019 |
| tree-1000 | areaPerNode | 20.7 | 112 | 20.7 | 20 |
| tree-1000 | angularLoss | 0.669 | 0.641 | 0.567 | 0.644 |
| scale-free-100 | time (ms) | 64.5 | 98.1 | 66.4 | 41.6 |
| scale-free-100 | longest block (ms) | 81 |  |  |  |
| scale-free-100 | not repeatable | 0 | 0 | 0 | 0 |
| scale-free-100 | crossings | 818 | 667 | 1,034 | 450 |
| scale-free-100 | overlaps | 0 | 0 | 0 | 0 |
| scale-free-100 | throughNodes | 0 | 25 | 72 | 0 |
| scale-free-100 | stress | 0.341 | 0.28 | 0.329 | 0.332 |
| scale-free-100 | edgeLengthVariation | 0.865 | 0.847 | 0.755 | 0.973 |
| scale-free-100 | bendsPerEdge | 0.551 | 0.762 | 1.35 | 1.12 |
| scale-free-100 | areaPerNode | 70.1 | 69.8 | 68.4 | 74.3 |
| scale-free-100 | angularLoss | 0.701 | 0.535 | 0.665 | 0.603 |
| components-1000 | time (ms) | 282 | 389 | 800 | 243 |
| components-1000 | longest block (ms) | 286 |  |  |  |
| components-1000 | not repeatable | 0 | 0 | 0 | 0 |
| components-1000 | crossings | 1,519 | 1,549 | 2,340 | 1,174 |
| components-1000 | overlaps | 0 | 0 | 0 | 0 |
| components-1000 | throughNodes | 0 | 72 | 435 | 0 |
| components-1000 | stress | 0.418 | 0.357 | 0.393 | 0.347 |
| components-1000 | edgeLengthVariation | 1.99 | 1.81 | 1.8 | 1.63 |
| components-1000 | bendsPerEdge | 0.285 | 0.235 | 0.91 | 0.327 |
| components-1000 | areaPerNode | 35.1 | 72.9 | 52.7 | 49.7 |
| components-1000 | angularLoss | 0.569 | 0.542 | 0.39 | 0.532 |
| real-hono-imports | time (ms) | 268 | 366 | 241 | 198 |
| real-hono-imports | longest block (ms) | 271 |  |  |  |
| real-hono-imports | not repeatable | 0 | 0 | 0 | 0 |
| real-hono-imports | crossings | 3,938 | 5,793 | 5,018 | 2,856 |
| real-hono-imports | overlaps | 0 | 0 | 0 | 0 |
| real-hono-imports | throughNodes | 0 | 44 | 140 | 1 |
| real-hono-imports | stress | 0.285 | 0.289 | 0.326 | 0.3 |
| real-hono-imports | edgeLengthVariation | 0.997 | 0.838 | 0.881 | 1.05 |
| real-hono-imports | bendsPerEdge | 0.731 | 1.04 | 1.49 | 1.55 |
| real-hono-imports | areaPerNode | 76 | 112 | 67.9 | 68.7 |
| real-hono-imports | angularLoss | 0.812 | 0.792 | 0.716 | 0.789 |
| real-adventureworks | time (ms) | 41.5 | 62.5 | 41.5 | 15.6 |
| real-adventureworks | longest block (ms) | 39.8 |  |  |  |
| real-adventureworks | not repeatable | 0 | 0 | 0 | 0 |
| real-adventureworks | crossings | 49 | 74 | 138 | 38 |
| real-adventureworks | overlaps | 0 | 0 | 0 | 0 |
| real-adventureworks | throughNodes | 0 | 5 | 36 | 0 |
| real-adventureworks | stress | 0.244 | 0.307 | 0.4 | 0.229 |
| real-adventureworks | edgeLengthVariation | 0.892 | 0.975 | 0.893 | 0.833 |
| real-adventureworks | bendsPerEdge | 0.267 | 0.384 | 1.12 | 0.337 |
| real-adventureworks | areaPerNode | 19.1 | 30.9 | 16.2 | 14.6 |
| real-adventureworks | angularLoss | 0.633 | 0.601 | 0.576 | 0.576 |
| real-cra-packages | time (ms) | 31 | 65 | 30.7 | 11 |
| real-cra-packages | longest block (ms) | 39.5 |  |  |  |
| real-cra-packages | not repeatable | 0 | 0 | 0 | 0 |
| real-cra-packages | crossings | 30 | 29 | 46 | 26 |
| real-cra-packages | overlaps | 0 | 0 | 0 | 0 |
| real-cra-packages | throughNodes | 0 | 4 | 12 | 0 |
| real-cra-packages | stress | 0.299 | 0.278 | 0.347 | 0.309 |
| real-cra-packages | edgeLengthVariation | 0.981 | 0.91 | 1.05 | 0.98 |
| real-cra-packages | bendsPerEdge | 0.226 | 0.226 | 0.976 | 0.31 |
| real-cra-packages | areaPerNode | 14.2 | 15.4 | 15.1 | 12.2 |
| real-cra-packages | angularLoss | 0.523 | 0.532 | 0.424 | 0.543 |

## layout-tree

| Case | Metric | graphspotlight | elk | dagre |
| --- | --- | ---: | ---: | ---: |
| tree-100 | time (ms) | 1.69 | 28.5 | 20.4 |
| tree-100 | longest block (ms) | 1.18 |  |  |
| tree-100 | not repeatable | 0 | 0 | 0 |
| tree-100 | crossings | 0 | 0 | 0 |
| tree-100 | overlaps | 0 | 0 | 0 |
| tree-100 | throughNodes | 0 | 8 | 1 |
| tree-100 | stress | 0.299 | 0.3 | 0.299 |
| tree-100 | edgeLengthVariation | 1.52 | 1.61 | 1.37 |
| tree-100 | bendsPerEdge | 0 | 0 | 0.869 |
| tree-100 | areaPerNode | 10.6 | 5.97 | 14.2 |
| tree-100 | angularLoss | 0.617 | 0.68 | 0.661 |
| tree-1000 | time (ms) | 14.6 | 319 | 304 |
| tree-1000 | longest block (ms) | 8.58 |  |  |
| tree-1000 | not repeatable | 0 | 0 | 0 |
| tree-1000 | crossings | 0 | 0 | 0 |
| tree-1000 | overlaps | 0 | 0 | 0 |
| tree-1000 | throughNodes | 0 | 164 | 21 |
| tree-1000 | stress | 0.323 | 0.322 | 0.323 |
| tree-1000 | edgeLengthVariation | 3.29 | 3.85 | 3.48 |
| tree-1000 | bendsPerEdge | 1.76 | 0 | 0.896 |
| tree-1000 | areaPerNode | 15.4 | 8.43 | 20.7 |
| tree-1000 | angularLoss | 0.858 | 0.67 | 0.567 |
| tree-10000 | time (ms) | 162 |  |  |
| tree-10000 | longest block (ms) | 146 |  |  |
| tree-10000 | not repeatable | 0 |  |  |
| tree-10000 | crossings | 0 |  |  |
| tree-10000 | overlaps | 0 |  |  |
| tree-10000 | throughNodes | 0 |  |  |
| tree-10000 | stress | 0.327 |  |  |
| tree-10000 | edgeLengthVariation | 7.93 |  |  |
| tree-10000 | bendsPerEdge | 1.74 |  |  |
| tree-10000 | areaPerNode | 20.4 |  |  |
| tree-10000 | angularLoss | 0.833 |  |  |

## layout-force

| Case | Metric | graphspotlight | graphspotlight-stress | graphspotlight-force | graphspotlight-force-atlas | forceatlas2 | d3-force | graphviz | cytoscape | g6 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| tree-100 | time (ms) | 26.6 | 12.6 | 55.9 | 15.7 | 19.6 | 78.8 | 39.7 | 211 | 89.6 |
| tree-100 | longest block (ms) | 20.7 | 14.1 | 83.2 | 12.2 |  |  |  |  |  |
| tree-100 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| tree-100 | crossings | 9 | 14 | 36 | 3 | 6 | 36 | 13 | 15 | 7 |
| tree-100 | overlaps | 0 | 0 | 0 | 0 | 42 | 0 | 18 | 27 | 64 |
| tree-100 | throughNodes | 13 | 24 | 34 | 2 | 15 | 30 | 27 | 19 | 60 |
| tree-100 | stress | 0.101 | 0.0965 | 0.162 | 0.125 | 0.144 | 0.191 | 0.0966 | 0.167 | 0.166 |
| tree-100 | edgeLengthVariation | 0.265 | 0.175 | 0.365 | 0.821 | 0.832 | 0.561 | 0.163 | 0.346 | 1.03 |
| tree-100 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| tree-100 | areaPerNode | 7.9 | 9.08 | 4.55 | 31.6 | 12.2 | 4.1 | 6.81 | 5.13 | 15.4 |
| tree-100 | angularLoss | 0.574 | 0.657 | 0.574 | 0.472 | 0.52 | 0.535 | 0.647 | 0.6 | 0.621 |
| tree-1000 | time (ms) | 285 | 62.1 | 1,128 | 88.4 | 888 | 1,463 | 2,649 | 24,417 | 6,280 |
| tree-1000 | longest block (ms) | 28.9 | 12.9 | 1,101 | 12.9 |  |  |  |  |  |
| tree-1000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| tree-1000 | crossings | 2,121 | 14,959 | 1,131 | 175 | 208 | 1,298 | 2,489 | 764 | 41 |
| tree-1000 | overlaps | 0 | 0 | 0 | 0 | 753 | 87 | 1,449 | 624 | 1,428 |
| tree-1000 | throughNodes | 1,116 | 1,907 | 1,120 | 234 | 945 | 1,002 | 4,212 | 1,362 | 2,345 |
| tree-1000 | stress | 0.39 | 0.197 | 0.171 | 0.153 | 0.187 | 0.193 | 0.124 | 0.199 | 0.172 |
| tree-1000 | edgeLengthVariation | 1.51 | 0.815 | 0.532 | 1.17 | 1.35 | 0.824 | 0.301 | 0.437 | 2.11 |
| tree-1000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| tree-1000 | areaPerNode | 51 | 97.4 | 4.2 | 24.7 | 8.78 | 3.77 | 1.86 | 3.23 | 43.6 |
| tree-1000 | angularLoss | 0.666 | 0.82 | 0.681 | 0.569 | 0.599 | 0.649 | 0.737 | 0.685 | 0.789 |
| dag-100 | time (ms) | 35.7 | 15.7 | 62.6 | 20.7 | 18.1 | 88.9 | 45 | 282 | 109 |
| dag-100 | longest block (ms) | 21 | 14.3 | 87 | 12.2 |  |  |  |  |  |
| dag-100 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| dag-100 | crossings | 53 | 53 | 118 | 39 | 50 | 170 | 58 | 67 | 61 |
| dag-100 | overlaps | 0 | 0 | 0 | 0 | 25 | 0 | 9 | 32 | 34 |
| dag-100 | throughNodes | 21 | 23 | 50 | 16 | 26 | 76 | 32 | 52 | 54 |
| dag-100 | stress | 0.0753 | 0.0724 | 0.167 | 0.0903 | 0.109 | 0.205 | 0.0733 | 0.161 | 0.135 |
| dag-100 | edgeLengthVariation | 0.254 | 0.211 | 0.326 | 0.496 | 0.523 | 0.436 | 0.203 | 0.329 | 0.551 |
| dag-100 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| dag-100 | areaPerNode | 19.3 | 24.8 | 4.28 | 21.8 | 9.99 | 4.17 | 12.4 | 7.29 | 14.3 |
| dag-100 | angularLoss | 0.454 | 0.462 | 0.518 | 0.407 | 0.414 | 0.54 | 0.393 | 0.538 | 0.423 |
| dag-1000 | time (ms) | 282 | 49.4 | 1,268 | 117 | 950 | 1,800 | 3,221 | 23,363 | 14,237 |
| dag-1000 | longest block (ms) | 20.3 | 26.5 | 1,132 | 15.3 |  |  |  |  |  |
| dag-1000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| dag-1000 | crossings | 1,016 | 1,100 | 3,372 | 593 | 2,103 | 8,886 | 1,050 | 2,740 | 1,341 |
| dag-1000 | overlaps | 0 | 0 | 0 | 0 | 961 | 152 | 299 | 700 | 1,017 |
| dag-1000 | throughNodes | 453 | 691 | 1,728 | 431 | 2,922 | 3,069 | 1,064 | 2,518 | 2,598 |
| dag-1000 | stress | 0.0389 | 0.0411 | 0.144 | 0.0596 | 0.182 | 0.281 | 0.0349 | 0.201 | 0.12 |
| dag-1000 | edgeLengthVariation | 0.294 | 0.502 | 0.412 | 0.55 | 0.685 | 0.57 | 0.239 | 0.332 | 0.711 |
| dag-1000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| dag-1000 | areaPerNode | 13.5 | 27.1 | 4.12 | 14.5 | 2.98 | 3.74 | 7.1 | 3.56 | 6.74 |
| dag-1000 | angularLoss | 0.442 | 0.488 | 0.552 | 0.394 | 0.441 | 0.525 | 0.447 | 0.53 | 0.467 |
| scale-free-100 | time (ms) | 34.4 | 16.8 | 69.4 | 17.6 | 16.2 | 80.1 | 61.3 | 253 | 80.9 |
| scale-free-100 | longest block (ms) | 21.2 | 12.1 | 92.5 | 12.3 |  |  |  |  |  |
| scale-free-100 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| scale-free-100 | crossings | 505 | 561 | 519 | 413 | 367 | 750 | 558 | 694 | 428 |
| scale-free-100 | overlaps | 0 | 0 | 0 | 0 | 15 | 13 | 4 | 32 | 17 |
| scale-free-100 | throughNodes | 115 | 116 | 168 | 129 | 116 | 230 | 108 | 274 | 145 |
| scale-free-100 | stress | 0.122 | 0.116 | 0.148 | 0.139 | 0.143 | 0.158 | 0.113 | 0.152 | 0.149 |
| scale-free-100 | edgeLengthVariation | 0.306 | 0.313 | 0.316 | 0.433 | 0.496 | 0.294 | 0.281 | 0.265 | 0.463 |
| scale-free-100 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| scale-free-100 | areaPerNode | 9.87 | 9.24 | 4.2 | 5.53 | 7.86 | 5.4 | 11 | 3.46 | 7.46 |
| scale-free-100 | angularLoss | 0.525 | 0.623 | 0.544 | 0.518 | 0.553 | 0.611 | 0.625 | 0.674 | 0.536 |
| scale-free-1000 | time (ms) | 256 | 45.9 | 1,183 | 116 | 1,004 | 1,630 | 5,948 | 23,841 | 15,418 |
| scale-free-1000 | longest block (ms) | 20.2 | 27 | 1,304 | 13.2 |  |  |  |  |  |
| scale-free-1000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| scale-free-1000 | crossings | 73,333 | 223,256 | 63,564 | 162,962 | 59,700 | 66,844 | 95,932 | 84,568 | 58,245 |
| scale-free-1000 | overlaps | 0 | 0 | 0 | 0 | 2,685 | 199 | 1,256 | 3,174 | 2,632 |
| scale-free-1000 | throughNodes | 5,803 | 10,900 | 8,101 | 11,350 | 17,994 | 9,498 | 16,829 | 25,975 | 18,101 |
| scale-free-1000 | stress | 0.185 | 0.197 | 0.19 | 0.213 | 0.183 | 0.19 | 0.155 | 0.184 | 0.185 |
| scale-free-1000 | edgeLengthVariation | 0.477 | 0.522 | 0.477 | 0.526 | 0.522 | 0.471 | 0.453 | 0.273 | 0.524 |
| scale-free-1000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| scale-free-1000 | areaPerNode | 13.7 | 9.47 | 4.32 | 6.29 | 1.04 | 3.74 | 1.93 | 0.974 | 1.09 |
| scale-free-1000 | angularLoss | 0.497 | 0.738 | 0.499 | 0.707 | 0.519 | 0.515 | 0.702 | 0.66 | 0.518 |
| grid-100 | time (ms) | 22.6 | 11.8 | 46 | 16.4 | 16.2 | 67.3 | 24.8 | 198 | 79.7 |
| grid-100 | longest block (ms) | 20.3 | 11.2 | 72.5 | 12.2 |  |  |  |  |  |
| grid-100 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| grid-100 | crossings | 0 | 0 | 113 | 0 | 0 | 212 | 0 | 8 | 0 |
| grid-100 | overlaps | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 0 |
| grid-100 | throughNodes | 0 | 0 | 31 | 0 | 0 | 95 | 0 | 1 | 0 |
| grid-100 | stress | 0.0177 | 0.0164 | 0.164 | 0.0263 | 0.0251 | 0.224 | 0.0164 | 0.0219 | 0.0471 |
| grid-100 | edgeLengthVariation | 0.0767 | 0.0161 | 0.26 | 0.224 | 0.215 | 0.33 | 0.0134 | 0.0934 | 0.34 |
| grid-100 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| grid-100 | areaPerNode | 31.4 | 21.9 | 5.58 | 10.9 | 34.5 | 6.22 | 36.9 | 9.9 | 33.8 |
| grid-100 | angularLoss | 0.148 | 0.108 | 0.64 | 0.205 | 0.188 | 0.661 | 0.106 | 0.23 | 0.24 |
| grid-1000 | time (ms) | 197 | 24.3 | 923 | 82.2 | 886 | 1,643 | 1,052 | 24,932 | 14,599 |
| grid-1000 | longest block (ms) | 24.2 | 15.7 | 950 | 13 |  |  |  |  |  |
| grid-1000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| grid-1000 | crossings | 0 | 0 | 3,752 | 0 | 2,240 | 9,151 | 0 | 2,855 | 901 |
| grid-1000 | overlaps | 0 | 0 | 0 | 0 | 69 | 64 | 0 | 134 | 146 |
| grid-1000 | throughNodes | 0 | 0 | 1,060 | 0 | 629 | 2,176 | 0 | 1,173 | 466 |
| grid-1000 | stress | 0.0137 | 0.0135 | 0.24 | 0.0198 | 0.21 | 0.334 | 0.0121 | 0.221 | 0.114 |
| grid-1000 | edgeLengthVariation | 0.068 | 0.103 | 0.372 | 0.16 | 0.526 | 0.436 | 0.0123 | 0.265 | 0.494 |
| grid-1000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| grid-1000 | areaPerNode | 39.5 | 25.8 | 5.83 | 10.4 | 12.5 | 8.45 | 69.8 | 4.4 | 27 |
| grid-1000 | angularLoss | 0.16 | 0.308 | 0.562 | 0.186 | 0.429 | 0.584 | 0.0485 | 0.543 | 0.311 |
| dense-100 | time (ms) | 25.8 | 14.3 | 61.6 | 19.2 | 20.3 | 72.1 | 93.1 | 262 | 110 |
| dense-100 | longest block (ms) | 21.1 | 12.5 | 80.8 | 12.3 |  |  |  |  |  |
| dense-100 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| dense-100 | crossings | 66,448 | 71,121 | 67,845 | 68,605 | 60,661 | 83,905 | 66,700 | 65,982 | 60,459 |
| dense-100 | overlaps | 0 | 0 | 0 | 0 | 57 | 6 | 57 | 250 | 52 |
| dense-100 | throughNodes | 1,711 | 1,790 | 2,270 | 2,088 | 2,934 | 3,619 | 2,807 | 6,523 | 2,936 |
| dense-100 | stress | 0.192 | 0.211 | 0.208 | 0.207 | 0.195 | 0.224 | 0.19 | 0.193 | 0.198 |
| dense-100 | edgeLengthVariation | 0.408 | 0.463 | 0.452 | 0.467 | 0.47 | 0.44 | 0.419 | 0.389 | 0.481 |
| dense-100 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| dense-100 | areaPerNode | 5.64 | 6.33 | 3.71 | 4.82 | 2.12 | 1.85 | 2.6 | 1 | 2.2 |
| dense-100 | angularLoss | 0.958 | 0.963 | 0.95 | 0.958 | 0.966 | 0.966 | 0.965 | 0.964 | 0.959 |
| dense-1000 | time (ms) | 269 | 53.1 | 1,201 | 131 | 954 | 1,585 | 5,196 | 29,844 | 16,021 |
| dense-1000 | longest block (ms) | 23.8 | 13.6 | 1,171 | 13.6 |  |  |  |  |  |
| dense-1000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| dense-1000 | crossings | 7,216,088 | 9,808,680 | 6,085,980 | 8,815,444 | 5,616,440 | 6,762,060 | 6,611,444 | 6,568,364 | 5,598,356 |
| dense-1000 | overlaps | 2 | 0 | 0 | 0 | 10,003 | 774 | 4,760 | 14,242 | 9,785 |
| dense-1000 | throughNodes | 81,704 | 76,898 | 92,192 | 90,242 | 367,526 | 124,644 | 246,166 | 477,632 | 363,992 |
| dense-1000 | stress | 0.223 | 0.242 | 0.22 | 0.241 | 0.211 | 0.216 | 0.207 | 0.215 | 0.212 |
| dense-1000 | edgeLengthVariation | 0.467 | 0.485 | 0.489 | 0.493 | 0.52 | 0.493 | 0.49 | 0.406 | 0.52 |
| dense-1000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| dense-1000 | areaPerNode | 7.08 | 8.76 | 3.35 | 5.9 | 0.288 | 1.76 | 0.567 | 0.236 | 0.314 |
| dense-1000 | angularLoss | 0.963 | 0.968 | 0.958 | 0.967 | 0.96 | 0.961 | 0.965 | 0.976 | 0.957 |
| clustered-100 | time (ms) | 22.2 | 11.7 | 45.5 | 16.6 | 17 | 61.7 | 38.8 | 200 | 77.4 |
| clustered-100 | longest block (ms) | 20.5 | 11.5 | 64.3 | 12.2 |  |  |  |  |  |
| clustered-100 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| clustered-100 | crossings | 123 | 141 | 197 | 95 | 107 | 192 | 140 | 156 | 113 |
| clustered-100 | overlaps | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 2 | 0 |
| clustered-100 | throughNodes | 28 | 38 | 56 | 44 | 29 | 75 | 25 | 48 | 38 |
| clustered-100 | stress | 0.0405 | 0.0345 | 0.196 | 0.0591 | 0.105 | 0.145 | 0.0343 | 0.1 | 0.195 |
| clustered-100 | edgeLengthVariation | 0.224 | 0.221 | 0.277 | 0.398 | 0.476 | 0.266 | 0.217 | 0.26 | 0.721 |
| clustered-100 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| clustered-100 | areaPerNode | 25.9 | 20 | 5.31 | 14.9 | 38.4 | 7.76 | 44.8 | 8.23 | 54.2 |
| clustered-100 | angularLoss | 0.621 | 0.63 | 0.657 | 0.611 | 0.631 | 0.661 | 0.628 | 0.662 | 0.645 |
| clustered-1000 | time (ms) | 210 | 31 | 957 | 98 | 911 | 1,378 | 1,995 | 22,442 | 14,607 |
| clustered-1000 | longest block (ms) | 26.2 | 13.8 | 946 | 12.9 |  |  |  |  |  |
| clustered-1000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| clustered-1000 | crossings | 3,139 | 4,130 | 5,094 | 1,668 | 2,353 | 6,748 | 3,329 | 3,531 | 1,726 |
| clustered-1000 | overlaps | 0 | 0 | 0 | 0 | 93 | 81 | 57 | 192 | 373 |
| clustered-1000 | throughNodes | 741 | 968 | 1,392 | 663 | 834 | 1,757 | 838 | 1,401 | 1,336 |
| clustered-1000 | stress | 0.0455 | 0.043 | 0.262 | 0.0497 | 0.279 | 0.305 | 0.0366 | 0.154 | 0.17 |
| clustered-1000 | edgeLengthVariation | 0.415 | 0.542 | 0.544 | 0.606 | 0.956 | 0.681 | 0.309 | 0.315 | 1.09 |
| clustered-1000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| clustered-1000 | areaPerNode | 22 | 21.4 | 5.47 | 14.5 | 18.2 | 8.23 | 26.2 | 4.38 | 48.6 |
| clustered-1000 | angularLoss | 0.674 | 0.712 | 0.681 | 0.623 | 0.645 | 0.685 | 0.694 | 0.692 | 0.678 |
| components-100 | time (ms) | 14.7 | 3.62 | 47.5 | 6.35 | 16.4 | 64.6 | 20.4 | 74.8 | 73.4 |
| components-100 | longest block (ms) | 12.5 | 3.26 | 74.9 | 7.52 |  |  |  |  |  |
| components-100 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| components-100 | crossings | 4 | 4 | 21 | 2 | 2 | 30 | 5 | 22 | 2 |
| components-100 | overlaps | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 | 0 |
| components-100 | throughNodes | 1 | 1 | 8 | 2 | 0 | 17 | 1 | 2 | 2 |
| components-100 | stress | 0.0417 | 0.0317 | 0.138 | 0.1 | 0.109 | 0.0783 | 0.0333 | 0.0972 | 0.167 |
| components-100 | edgeLengthVariation | 0.186 | 0.124 | 0.17 | 0.474 | 0.497 | 0.211 | 0.129 | 0.172 | 0.614 |
| components-100 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| components-100 | areaPerNode | 69.1 | 59.5 | 5.54 | 41.7 | 114 | 8.63 | 47.2 | 13.8 | 257 |
| components-100 | angularLoss | 0.313 | 0.327 | 0.522 | 0.315 | 0.31 | 0.457 | 0.335 | 0.408 | 0.369 |
| components-1000 | time (ms) | 319 | 164 | 951 | 237 | 934 | 1,484 | 823 | 5,683 | 10,607 |
| components-1000 | longest block (ms) | 21.4 | 14 | 896 | 13.2 |  |  |  |  |  |
| components-1000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| components-1000 | crossings | 676 | 806 | 1,056 | 505 | 629 | 1,169 | 840 | 1,077 | 487 |
| components-1000 | overlaps | 0 | 0 | 0 | 0 | 14 | 26 | 30 | 81 | 154 |
| components-1000 | throughNodes | 153 | 301 | 347 | 184 | 141 | 429 | 258 | 498 | 302 |
| components-1000 | stress | 0.115 | 0.0989 | 0.154 | 0.138 | 0.168 | 0.157 | 0.0989 | 0.136 | 0.168 |
| components-1000 | edgeLengthVariation | 0.533 | 0.249 | 0.439 | 0.931 | 1.03 | 0.523 | 0.228 | 0.301 | 1.19 |
| components-1000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| components-1000 | areaPerNode | 40.7 | 42.4 | 5.81 | 17.7 | 47.6 | 9.33 | 26.1 | 11.6 | 942 |
| components-1000 | angularLoss | 0.369 | 0.384 | 0.494 | 0.384 | 0.385 | 0.448 | 0.393 | 0.433 | 0.454 |
| clustered-10000 | time (ms) | 372 | 406 | 20,960 | 1,434 | 21,822 | 33,006 |  |  |  |
| clustered-10000 | longest block (ms) | 21.2 | 23.2 | 20,662 | 22.1 |  |  |  |  |  |
| clustered-10000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 |  |  |  |
| clustered-10000 | crossings | 27,642 | 78,881 | 180,026 | 24,383 | 150,162 | 319,937 |  |  |  |
| clustered-10000 | overlaps | 0 | 0 | 0 | 0 | 12,879 | 702 |  |  |  |
| clustered-10000 | throughNodes | 6,785 | 15,965 | 33,377 | 11,081 | 68,478 | 43,530 |  |  |  |
| clustered-10000 | stress | 0.0799 | 0.0187 | 0.636 | 0.261 | 0.683 | 0.706 |  |  |  |
| clustered-10000 | edgeLengthVariation | 0.654 | 1.05 | 0.913 | 0.855 | 1.22 | 1.04 |  |  |  |
| clustered-10000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 |  |  |  |
| clustered-10000 | areaPerNode | 79.1 | 89.6 | 5.86 | 11.6 | 3.15 | 9.01 |  |  |  |
| clustered-10000 | angularLoss | 0.692 | 0.749 | 0.701 | 0.702 | 0.711 | 0.708 |  |  |  |
| scale-free-10000 | time (ms) | 385 | 1,495 | 25,457 | 2,267 | 20,242 | 33,540 |  |  |  |
| scale-free-10000 | longest block (ms) | 21.6 | 115 | 22,840 | 57.1 |  |  |  |  |  |
| scale-free-10000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 |  |  |  |
| scale-free-10000 | crossings | 7,286,602 | 35,855,633 | 6,598,857 | 27,207,618 | 6,416,229 | 6,509,171 |  |  |  |
| scale-free-10000 | overlaps | 0 | 0 | 0 | 0 | 293,413 | 2,315 |  |  |  |
| scale-free-10000 | throughNodes | 205,868 | 450,290 | 296,530 | 460,185 | 2,163,008 | 328,744 |  |  |  |
| scale-free-10000 | stress | 0.198 | 0.212 | 0.188 | 0.228 | 0.183 | 0.18 |  |  |  |
| scale-free-10000 | edgeLengthVariation | 0.555 | 0.5 | 0.52 | 0.509 | 0.532 | 0.525 |  |  |  |
| scale-free-10000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 |  |  |  |
| scale-free-10000 | areaPerNode | 12.2 | 13.9 | 4.96 | 9.84 | 0.115 | 4.16 |  |  |  |
| scale-free-10000 | angularLoss | 0.51 | 0.759 | 0.493 | 0.743 | 0.521 | 0.496 |  |  |  |
| grid-10000 | time (ms) | 313 | 336 | 15,824 | 1,299 | 17,876 | 26,607 |  |  |  |
| grid-10000 | longest block (ms) | 21.5 | 24.7 | 15,376 | 21.5 |  |  |  |  |  |
| grid-10000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 |  |  |  |
| grid-10000 | crossings | 63 | 0 | 71,085 | 0 | 273,754 | 1,064,545 |  |  |  |
| grid-10000 | overlaps | 0 | 0 | 0 | 0 | 16,203 | 823 |  |  |  |
| grid-10000 | throughNodes | 63 | 0 | 17,947 | 0 | 111,268 | 86,621 |  |  |  |
| grid-10000 | stress | 0.018 | 0.0123 | 0.354 | 0.0222 | 0.485 | 0.513 |  |  |  |
| grid-10000 | edgeLengthVariation | 0.173 | 0.113 | 0.518 | 0.147 | 0.538 | 0.564 |  |  |  |
| grid-10000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 |  |  |  |
| grid-10000 | areaPerNode | 46.4 | 22.5 | 5.83 | 9.83 | 1.52 | 8.71 |  |  |  |
| grid-10000 | angularLoss | 0.249 | 0.278 | 0.45 | 0.188 | 0.576 | 0.658 |  |  |  |
| scale-free-100000 | time (ms) | 3,015 |  |  |  |  |  |  |  |  |
| scale-free-100000 | longest block (ms) | 45.5 |  |  |  |  |  |  |  |  |
| scale-free-100000 | not repeatable | 0 |  |  |  |  |  |  |  |  |
| scale-free-100000 | crossings | 741,041,637 |  |  |  |  |  |  |  |  |
| scale-free-100000 | overlaps | 492 |  |  |  |  |  |  |  |  |
| scale-free-100000 | throughNodes | 7,873,259 |  |  |  |  |  |  |  |  |
| scale-free-100000 | stress | 0.201 |  |  |  |  |  |  |  |  |
| scale-free-100000 | edgeLengthVariation | 0.608 |  |  |  |  |  |  |  |  |
| scale-free-100000 | bendsPerEdge | 0 |  |  |  |  |  |  |  |  |
| scale-free-100000 | areaPerNode | 8.6 |  |  |  |  |  |  |  |  |
| scale-free-100000 | angularLoss | 0.521 |  |  |  |  |  |  |  |  |
| clustered-100000 | time (ms) | 3,856 | 7,875 |  | 17,479 |  |  |  |  |  |
| clustered-100000 | longest block (ms) | 34.9 | 181 |  | 223 |  |  |  |  |  |
| clustered-100000 | not repeatable | 0 | 0 |  | 0 |  |  |  |  |  |
| clustered-100000 | crossings | 340,777 | 912,210 |  | 322,919 |  |  |  |  |  |
| clustered-100000 | overlaps | 0 | 0 |  | 0 |  |  |  |  |  |
| clustered-100000 | throughNodes | 83,826 | 168,114 |  | 155,114 |  |  |  |  |  |
| clustered-100000 | stress | 0.181 | 0.0099 |  | 0.602 |  |  |  |  |  |
| clustered-100000 | edgeLengthVariation | 0.784 | 1.34 |  | 0.956 |  |  |  |  |  |
| clustered-100000 | bendsPerEdge | 0 | 0 |  | 0 |  |  |  |  |  |
| clustered-100000 | areaPerNode | 559 | 1,919 |  | 16.5 |  |  |  |  |  |
| clustered-100000 | angularLoss | 0.709 | 0.76 |  | 0.725 |  |  |  |  |  |
| real-hono-imports | time (ms) | 52.9 | 34.1 | 116 | 36.9 | 39.2 | 141 | 144 | 699 | 699 |
| real-hono-imports | longest block (ms) | 21.1 | 15.2 | 173 | 12.9 |  |  |  |  |  |
| real-hono-imports | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| real-hono-imports | crossings | 2,264 | 2,207 | 2,866 | 1,815 | 1,761 | 3,468 | 2,740 | 2,554 | 1,683 |
| real-hono-imports | overlaps | 0 | 0 | 0 | 0 | 144 | 0 | 158 | 137 | 157 |
| real-hono-imports | throughNodes | 379 | 450 | 585 | 392 | 780 | 562 | 1,197 | 1,057 | 979 |
| real-hono-imports | stress | 0.112 | 0.0971 | 0.138 | 0.128 | 0.135 | 0.165 | 0.096 | 0.144 | 0.203 |
| real-hono-imports | edgeLengthVariation | 0.432 | 0.371 | 0.44 | 0.571 | 0.588 | 0.521 | 0.37 | 0.395 | 0.72 |
| real-hono-imports | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| real-hono-imports | areaPerNode | 5.9 | 8.42 | 4.43 | 10.8 | 4.58 | 4.06 | 3.06 | 2.82 | 6.11 |
| real-hono-imports | angularLoss | 0.781 | 0.8 | 0.797 | 0.748 | 0.762 | 0.79 | 0.846 | 0.833 | 0.755 |
| real-adventureworks | time (ms) | 15.3 | 5.67 | 32.4 | 8.11 | 7.8 | 45.8 | 21.8 | 99.2 | 36.6 |
| real-adventureworks | longest block (ms) | 14.1 | 6.88 | 44 | 9.53 |  |  |  |  |  |
| real-adventureworks | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| real-adventureworks | crossings | 27 | 25 | 45 | 14 | 16 | 93 | 25 | 37 | 19 |
| real-adventureworks | overlaps | 0 | 0 | 0 | 0 | 16 | 0 | 11 | 19 | 21 |
| real-adventureworks | throughNodes | 10 | 15 | 22 | 16 | 24 | 52 | 21 | 36 | 39 |
| real-adventureworks | stress | 0.0608 | 0.0553 | 0.119 | 0.0756 | 0.0878 | 0.222 | 0.0564 | 0.121 | 0.108 |
| real-adventureworks | edgeLengthVariation | 0.253 | 0.211 | 0.358 | 0.481 | 0.498 | 0.506 | 0.209 | 0.317 | 0.57 |
| real-adventureworks | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| real-adventureworks | areaPerNode | 11.2 | 12.3 | 4.99 | 21.5 | 10 | 4.06 | 8.22 | 6.27 | 14.3 |
| real-adventureworks | angularLoss | 0.395 | 0.413 | 0.539 | 0.418 | 0.375 | 0.504 | 0.457 | 0.438 | 0.403 |
| real-cra-packages | time (ms) | 12.2 | 7.43 | 34.3 | 7.35 | 6.84 | 44 | 19.9 | 88.4 | 33 |
| real-cra-packages | longest block (ms) | 13.5 | 6.95 | 49.8 | 7.45 |  |  |  |  |  |
| real-cra-packages | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| real-cra-packages | crossings | 21 | 39 | 63 | 22 | 17 | 77 | 32 | 28 | 26 |
| real-cra-packages | overlaps | 0 | 0 | 0 | 0 | 19 | 0 | 8 | 14 | 25 |
| real-cra-packages | throughNodes | 11 | 20 | 36 | 14 | 24 | 38 | 22 | 32 | 50 |
| real-cra-packages | stress | 0.0791 | 0.0692 | 0.148 | 0.107 | 0.114 | 0.202 | 0.0711 | 0.143 | 0.146 |
| real-cra-packages | edgeLengthVariation | 0.284 | 0.222 | 0.367 | 0.624 | 0.636 | 0.505 | 0.243 | 0.33 | 0.737 |
| real-cra-packages | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| real-cra-packages | areaPerNode | 9.35 | 10.6 | 4.37 | 20.1 | 8.61 | 4.1 | 9.58 | 6.36 | 11 |
| real-cra-packages | angularLoss | 0.492 | 0.506 | 0.599 | 0.505 | 0.48 | 0.585 | 0.512 | 0.566 | 0.515 |
| real-graphspotlight-files | time (ms) | 179 | 171 | 343 | 195 | 259 | 506 | 731 | 2,019 | 3,157 |
| real-graphspotlight-files | longest block (ms) | 20.9 | 13.2 | 355 | 13.4 |  |  |  |  |  |
| real-graphspotlight-files | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| real-graphspotlight-files | crossings | 22,265 | 60,291 | 21,291 | 15,908 | 15,371 | 17,423 | 27,962 | 24,747 | 13,497 |
| real-graphspotlight-files | overlaps | 0 | 0 | 0 | 0 | 212 | 43 | 494 | 457 | 273 |
| real-graphspotlight-files | throughNodes | 1,535 | 2,966 | 2,362 | 1,838 | 2,167 | 2,280 | 4,707 | 5,275 | 2,560 |
| real-graphspotlight-files | stress | 0.146 | 0.153 | 0.17 | 0.154 | 0.173 | 0.155 | 0.112 | 0.133 | 0.179 |
| real-graphspotlight-files | edgeLengthVariation | 0.555 | 0.525 | 0.588 | 0.631 | 0.836 | 0.612 | 0.439 | 0.484 | 0.863 |
| real-graphspotlight-files | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| real-graphspotlight-files | areaPerNode | 15.8 | 9.4 | 4.5 | 8.22 | 10.3 | 6.79 | 3.03 | 1.92 | 7.41 |
| real-graphspotlight-files | angularLoss | 0.82 | 0.862 | 0.84 | 0.819 | 0.821 | 0.831 | 0.879 | 0.873 | 0.821 |

## routing

| Case | Metric | graphspotlight |
| --- | --- | ---: |
| dag-100 | time (ms) | 3.86 |
| dag-100 | sharedLength | 0 |
| dag-100 | crossings | 59 |
| dag-100 | overlaps | 0 |
| dag-100 | throughNodes | 0 |
| dag-100 | stress | 0.0753 |
| dag-100 | edgeLengthVariation | 0.283 |
| dag-100 | bendsPerEdge | 1.44 |
| dag-100 | areaPerNode | 19.3 |
| dag-100 | angularLoss | 0.559 |
| dag-500 | time (ms) | 8.29 |
| dag-500 | sharedLength | 0.000592 |
| dag-500 | crossings | 502 |
| dag-500 | overlaps | 0 |
| dag-500 | throughNodes | 0 |
| dag-500 | stress | 0.0446 |
| dag-500 | edgeLengthVariation | 0.285 |
| dag-500 | bendsPerEdge | 1.54 |
| dag-500 | areaPerNode | 14.9 |
| dag-500 | angularLoss | 0.587 |
| clustered-1000 | time (ms) | 24.9 |
| clustered-1000 | sharedLength | 0.0000944 |
| clustered-1000 | crossings | 3,443 |
| clustered-1000 | overlaps | 0 |
| clustered-1000 | throughNodes | 0 |
| clustered-1000 | stress | 0.0455 |
| clustered-1000 | edgeLengthVariation | 0.43 |
| clustered-1000 | bendsPerEdge | 1.58 |
| clustered-1000 | areaPerNode | 22 |
| clustered-1000 | angularLoss | 0.795 |
| grid-1000 | time (ms) | 22.5 |
| grid-1000 | sharedLength | 0 |
| grid-1000 | crossings | 12 |
| grid-1000 | overlaps | 0 |
| grid-1000 | throughNodes | 0 |
| grid-1000 | stress | 0.0137 |
| grid-1000 | edgeLengthVariation | 0.0705 |
| grid-1000 | bendsPerEdge | 1 |
| grid-1000 | areaPerNode | 39.5 |
| grid-1000 | angularLoss | 0.949 |
| real-hono-imports | time (ms) | 9.33 |
| real-hono-imports | sharedLength | 0.00354 |
| real-hono-imports | crossings | 3,069 |
| real-hono-imports | overlaps | 0 |
| real-hono-imports | throughNodes | 5 |
| real-hono-imports | stress | 0.112 |
| real-hono-imports | edgeLengthVariation | 0.465 |
| real-hono-imports | bendsPerEdge | 2.85 |
| real-hono-imports | areaPerNode | 5.9 |
| real-hono-imports | angularLoss | 0.882 |
| real-adventureworks | time (ms) | 2.85 |
| real-adventureworks | sharedLength | 0 |
| real-adventureworks | crossings | 27 |
| real-adventureworks | overlaps | 0 |
| real-adventureworks | throughNodes | 0 |
| real-adventureworks | stress | 0.0608 |
| real-adventureworks | edgeLengthVariation | 0.299 |
| real-adventureworks | bendsPerEdge | 1.52 |
| real-adventureworks | areaPerNode | 11.2 |
| real-adventureworks | angularLoss | 0.593 |
| real-graphspotlight-files | time (ms) | 157 |
| real-graphspotlight-files | sharedLength | 0.0663 |
| real-graphspotlight-files | crossings | 24,611 |
| real-graphspotlight-files | overlaps | 0 |
| real-graphspotlight-files | throughNodes | 242 |
| real-graphspotlight-files | stress | 0.146 |
| real-graphspotlight-files | edgeLengthVariation | 0.492 |
| real-graphspotlight-files | bendsPerEdge | 2.74 |
| real-graphspotlight-files | areaPerNode | 15.8 |
| real-graphspotlight-files | angularLoss | 0.921 |

## stability

| Case | Metric | graphspotlight |
| --- | --- | ---: |
| automatic clustered-1000 | time (ms) | 265 |
| automatic clustered-1000 | meanMove (edges) | 4.43 |
| automatic clustered-1000 | p95Move (edges) | 18 |
| automatic clustered-1000 | maxMove (edges) | 79.2 |
| automatic clustered-1000 | stress against fresh | 1.07 |
| automatic clustered-1000 | crossings against fresh | 1.07 |
| automatic clustered-1000 | overlaps | 0 |
| hierarchical-keep-order dag-500 | time (ms) | 104 |
| hierarchical-keep-order dag-500 | meanMove (edges) | 0.338 |
| hierarchical-keep-order dag-500 | p95Move (edges) | 1.13 |
| hierarchical-keep-order dag-500 | maxMove (edges) | 10.5 |
| hierarchical-keep-order dag-500 | stress against fresh | 1.13 |
| hierarchical-keep-order dag-500 | crossings against fresh | 1.7 |
| hierarchical-keep-order dag-500 | overlaps | 0 |
| automatic scale-free-1000 | time (ms) | 245 |
| automatic scale-free-1000 | meanMove (edges) | 0.716 |
| automatic scale-free-1000 | p95Move (edges) | 3.77 |
| automatic scale-free-1000 | maxMove (edges) | 14.8 |
| automatic scale-free-1000 | stress against fresh | 0.885 |
| automatic scale-free-1000 | crossings against fresh | 0.843 |
| automatic scale-free-1000 | overlaps | 0 |
| automatic real-hono-imports | time (ms) | 61.8 |
| automatic real-hono-imports | meanMove (edges) | 0.552 |
| automatic real-hono-imports | p95Move (edges) | 2.16 |
| automatic real-hono-imports | maxMove (edges) | 13.5 |
| automatic real-hono-imports | stress against fresh | 1.06 |
| automatic real-hono-imports | crossings against fresh | 1.14 |
| automatic real-hono-imports | overlaps | 0 |
| automatic clustered-5000 | time (ms) | 513 |
| automatic clustered-5000 | meanMove (edges) | 27.3 |
| automatic clustered-5000 | p95Move (edges) | 77 |
| automatic clustered-5000 | maxMove (edges) | 197 |
| automatic clustered-5000 | stress against fresh | 0.889 |
| automatic clustered-5000 | crossings against fresh | 1.11 |
| automatic clustered-5000 | overlaps | 0 |
| incremental clustered-1000 | time (ms) | 163 |
| incremental clustered-1000 | meanMove (edges) | 0 |
| incremental clustered-1000 | p95Move (edges) | 0 |
| incremental clustered-1000 | maxMove (edges) | 0 |
| incremental clustered-1000 | stress against fresh | 6.14 |
| incremental clustered-1000 | crossings against fresh | 6.32 |
| incremental clustered-1000 | overlaps | 30 |
| hierarchical dag-500 | time (ms) | 155 |
| hierarchical dag-500 | meanMove (edges) | 5.28 |
| hierarchical dag-500 | p95Move (edges) | 14.5 |
| hierarchical dag-500 | maxMove (edges) | 32.6 |
| hierarchical dag-500 | stress against fresh | 1 |
| hierarchical dag-500 | crossings against fresh | 1 |
| hierarchical dag-500 | overlaps | 0 |
| hierarchical-keep-order real-hono-imports | time (ms) | 124 |
| hierarchical-keep-order real-hono-imports | meanMove (edges) | 0.291 |
| hierarchical-keep-order real-hono-imports | p95Move (edges) | 0.866 |
| hierarchical-keep-order real-hono-imports | maxMove (edges) | 6.31 |
| hierarchical-keep-order real-hono-imports | stress against fresh | 1.11 |
| hierarchical-keep-order real-hono-imports | crossings against fresh | 1.65 |
| hierarchical-keep-order real-hono-imports | overlaps | 0 |

## analysis

| Case | Metric | graphspotlight | graphology |
| --- | --- | ---: | ---: |
| components scale-free-1000 | time (ms) | 1.07 | 2.48 |
| components scale-free-10000 | time (ms) | 11.2 | 21.9 |
| components clustered-100000 | time (ms) | 185 | 249 |
| pagerank scale-free-1000 | time (ms) | 2.57 | 1.22 |
| pagerank scale-free-1000 | difference | 0.00128 |  |
| pagerank scale-free-10000 | time (ms) | 12.3 | 10.4 |
| pagerank scale-free-10000 | difference | 0.0993 |  |
| pagerank clustered-100000 | time (ms) | 355 | 193 |
| pagerank clustered-100000 | difference | 0.337 |  |
| betweenness scale-free-1000 | time (ms) | 86.3 | 108 |
| betweenness scale-free-1000 | difference | 1.67e-16 |  |
| communities scale-free-1000 | time (ms) | 21.9 | 4.91 |
| communities scale-free-1000 | modularity loss | 0.466 | 0.477 |
| communities scale-free-10000 | time (ms) | 119 | 45.9 |
| communities scale-free-10000 | modularity loss | 0.458 | 0.468 |
| communities clustered-100000 | time (ms) | 487 | 256 |
| communities clustered-100000 | modularity loss | 0.00749 | 0.00765 |
| shortest-path scale-free-1000 | time (ms) | 0.619 | 0.0184 |
| shortest-path scale-free-10000 | time (ms) | 6.08 | 0.0485 |
| shortest-path clustered-100000 | time (ms) | 154 | 0.0195 |

## browser

| Case | Metric | graphspotlight | graphspotlight-webgl | sigma | cytoscape | g6 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 100 | first image (ms) | 33.4 | 237 | 405 | 113 | 138 |
| 100 | heap (MB) | 1.48 | 1.53 | 1.87 | 3.18 | 6.77 |
| 100 | pan script (ms) | 0.642 | 0.828 | 1.15 | 0.624 | 2.8 |
| 100 | pan frame p95 (ms) | 16.7 | 33.3 | 33.4 | 16.7 | 16.7 |
| 100 | zoom script (ms) | 0.523 | 0.709 | 0.711 | 1.91 | 2.55 |
| 100 | zoom frame p95 (ms) | 16.7 | 33.4 | 33.3 | 16.8 | 16.7 |
| 100 | pan-near script (ms) | 0.545 | 0.336 | 0.769 | 0.267 | 2.98 |
| 100 | pan-near frame p95 (ms) | 16.7 | 16.7 | 16.7 | 16.8 | 16.7 |
| 100 | hover script (ms) | 7.08 | 0.762 | 1.12 | 4.22 | 2.85 |
| 100 | hover frame p95 (ms) | 16.8 | 33.3 | 33.3 | 16.7 | 16.7 |
| 100 | drag script (ms) | 0.88 | 0.988 | 1.11 | 3.17 | 2.68 |
| 100 | drag frame p95 (ms) | 16.7 | 33.3 | 33.4 | 16.7 | 16.7 |
| 100 | idle work (ms/s) | 0.183 | 0.185 |  |  |  |
| 1000 | first image (ms) | 78.9 | 221 | 436 | 255 | 411 |
| 1000 | heap (MB) | 3.08 | 2.51 | 4.37 | 13.5 | 33.6 |
| 1000 | pan script (ms) | 1.57 | 0.282 | 0.517 | 4.19 | 23.6 |
| 1000 | pan frame p95 (ms) | 16.7 | 66.8 | 66.7 | 33.3 | 50.1 |
| 1000 | zoom script (ms) | 1.56 | 0.699 | 0.498 | 3.75 | 26.3 |
| 1000 | zoom frame p95 (ms) | 33.4 | 133 | 83.3 | 50 | 100 |
| 1000 | pan-near script (ms) | 1.56 | 0.399 | 0.437 | 0.233 | 20.5 |
| 1000 | pan-near frame p95 (ms) | 33.3 | 117 | 83.3 | 16.7 | 50.1 |
| 1000 | hover script (ms) | 2.67 | 1.12 | 2.03 | 14.8 | 19.6 |
| 1000 | hover frame p95 (ms) | 16.7 | 99.9 | 66.8 | 33.4 | 50 |
| 1000 | drag script (ms) | 2.3 | 1.27 | 1.77 | 14.5 | 23.7 |
| 1000 | drag frame p95 (ms) | 16.8 | 83.2 | 66.7 | 33.4 | 50.1 |
| 1000 | idle work (ms/s) | 0.273 | 0.109 |  |  |  |
| 10000 | first image (ms) | 303 |  |  | 2,295 | 3,461 |
| 10000 | heap (MB) | 18.6 |  |  | 114 | 293 |
| 10000 | pan script (ms) | 7.64 |  |  | 60.6 | 314 |
| 10000 | pan frame p95 (ms) | 83.4 |  |  | 367 | 400 |
| 10000 | zoom script (ms) | 7.33 |  |  | 109 | 381 |
| 10000 | zoom frame p95 (ms) | 167 |  |  | 417 | 467 |
| 10000 | pan-near script (ms) | 5.53 |  |  | 144 | 334 |
| 10000 | pan-near frame p95 (ms) | 117 |  |  | 250 | 467 |
| 10000 | hover script (ms) | 27.1 |  |  | 282 | 321 |
| 10000 | hover frame p95 (ms) | 117 |  |  | 333 | 400 |
| 10000 | drag script (ms) | 27.6 |  |  | 286 | 303 |
| 10000 | drag frame p95 (ms) | 150 |  |  | 317 | 350 |
| 10000 | idle work (ms/s) | 0.092 |  |  |  |  |

## browser-labels

| Case | Metric | graphspotlight |
| --- | --- | ---: |
| 1000 | first image (ms) | 74.8 |
| 1000 | heap (MB) | 3.65 |
| 1000 | pan script (ms) | 3.17 |
| 1000 | pan frame p95 (ms) | 16.8 |
| 1000 | zoom script (ms) | 3.18 |
| 1000 | zoom frame p95 (ms) | 33.4 |
| 1000 | pan-near script (ms) | 3.07 |
| 1000 | pan-near frame p95 (ms) | 33.3 |
| 1000 | hover script (ms) | 4.25 |
| 1000 | hover frame p95 (ms) | 16.7 |
| 1000 | drag script (ms) | 3.6 |
| 1000 | drag frame p95 (ms) | 16.7 |
| 10000 | first image (ms) | 287 |
| 10000 | heap (MB) | 20.1 |
| 10000 | pan script (ms) | 8.7 |
| 10000 | pan frame p95 (ms) | 83.4 |
| 10000 | zoom script (ms) | 11.3 |
| 10000 | zoom frame p95 (ms) | 183 |
| 10000 | pan-near script (ms) | 8.81 |
| 10000 | pan-near frame p95 (ms) | 183 |
| 10000 | hover script (ms) | 28.3 |
| 10000 | hover frame p95 (ms) | 150 |
| 10000 | drag script (ms) | 27.9 |
| 10000 | drag frame p95 (ms) | 150 |

## labels

| Case | Metric | graphspotlight |
| --- | --- | ---: |
| 1000 | overlaps at 1 | 0 |
| 1000 | overlaps at 2 | 0 |
| 1000 | overlaps at 0.1 | 0 |
| 1000 | overlaps at 0.25 | 0 |
| 1000 | overlaps at 0.5 | 0 |
| 10000 | overlaps at 1 | 0 |
| 10000 | overlaps at 2 | 0 |
| 10000 | overlaps at 0.1 | 0 |
| 10000 | overlaps at 0.25 | 0 |
| 10000 | overlaps at 0.5 | 0 |

## leak

| Case | Metric | graphspotlight | graphspotlight-webgl |
| --- | --- | ---: | ---: |
| graphspotlight | per create and destroy (KB) | 3.38 |  |
| graphspotlight-webgl | per create and destroy (KB) |  | 1.05 |

## size

| Case | Metric | graphspotlight |
| --- | --- | ---: |
| download | Graph first download (KB) | 186 |
| download | SlimGraph first download (KB) | 174 |
| download | package adapter-csv (KB) | 8.3 |
| download | package adapter-diagram (KB) | 23.1 |
| download | package adapter-gexf (KB) | 16.2 |
| download | package adapter-graphml (KB) | 14.9 |
| download | package adapter-graphology (KB) | 9.16 |
| download | package adapter-maplibre (KB) | 46.7 |
| download | package adapter-neo4j (KB) | 4.91 |
| download | package analytics (KB) | 44.4 |
| download | package angular (KB) | 25 |
| download | package core (KB) | 28.6 |
| download | package editing (KB) | 39.3 |
| download | package engine (KB) | 260 |
| download | package export-browser (KB) | 180 |
| download | package interactions (KB) | 63.7 |
| download | package layer-density (KB) | 5.69 |
| download | package layer-minimap (KB) | 8.69 |
| download | package layout-elk (KB) | 9.69 |
| download | package layout-webgl (KB) | 6.13 |
| download | package layouts (KB) | 206 |
| download | package react (KB) | 31.6 |
| download | package renderer (KB) | 248 |
| download | package renderer-webgl (KB) | 31.6 |
| download | package spatial (KB) | 19.7 |
| download | package svelte (KB) | 0.945 |
| download | package vue (KB) | 22.3 |

## Not measured

- core 100 graphspotlight: GraphError: Node id "n500" does not exist.
- core 100 graphology: NotFoundGraphError: Graph.dropNode: could not find the "n500" node in the graph.
- core 1000000 graphspotlight: over 180 s
- layout-force scale-free-100000 graphspotlight-stress: over 180 s
- layout-force scale-free-100000 graphspotlight-force-atlas: over 180 s
- browser 10000 graphspotlight-webgl: over 180 s
- browser 10000 sigma: over 180 s
- browser 100000 graphspotlight-webgl: over 180 s
- browser 100000 sigma: over 180 s
