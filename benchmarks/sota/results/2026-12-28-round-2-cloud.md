# Benchmark report

2026-12-28, commit 0a841f18, Node.js v22.24.0, Intel(R) Xeon(R) Processor @ 2.30GHz, 4 cores, linux 6.18.44-fc-v5796 x64.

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
| tree | graphspotlight | 0.957 |
| tree | elk | 1.13 |
| tree | dagre | 0.886 |
| force | graphspotlight | 0.559 |
| force | graphspotlight-stress | 0.645 |
| force | graphspotlight-force | 1.18 |
| force | graphspotlight-force-atlas | 0.632 |
| force | forceatlas2 | 2.15 |
| force | d3-force | 1.63 |
| force | graphviz | 1.09 |
| force | cytoscape | 2.51 |
| force | g6 | 2.5 |

## core

| Case | Metric | graphspotlight | graphology |
| --- | --- | ---: | ---: |
| 100 | load (ms) | 0.353 | 0.316 |
| 100 | heap (MB) | 0.0706 | 0.0755 |
| 100 | batch of 1,000 (ms) | 0.0472 | 0.00662 |
| 100 | read (µs) | 0.961 | 0.586 |
| 100 | neighbors (µs) | 4.15 | 1.5 |
| 100 | move (µs) | 2.94 | 0.807 |
| 100 | attribute (µs) | 2.69 | 0.437 |
| 100 | add-node (µs) | 2.54 | 0.5 |
| 100 | add-edge (µs) | 5.14 | 1.45 |
| 100 | remove-edge (µs) | 6.6 | 1.25 |
| 100 | remove-node (µs) | 16.4 | 3.04 |
| 1000 | load (ms) | 1.63 | 1.93 |
| 1000 | heap (MB) | 0.671 | 0.684 |
| 1000 | batch of 1,000 (ms) | 0.261 | 0.0922 |
| 1000 | read (µs) | 0.4 | 0.481 |
| 1000 | neighbors (µs) | 4.07 | 1.66 |
| 1000 | move (µs) | 2.75 | 0.555 |
| 1000 | attribute (µs) | 2.56 | 0.436 |
| 1000 | add-node (µs) | 2.33 | 0.371 |
| 1000 | add-edge (µs) | 3.7 | 1.34 |
| 1000 | remove-edge (µs) | 4.58 | 1.26 |
| 1000 | remove-node (µs) | 15.9 | 4.97 |
| 10000 | load (ms) | 16.9 | 47.5 |
| 10000 | heap (MB) | 7.22 | 9.5 |
| 10000 | batch of 1,000 (ms) | 0.666 | 0.286 |
| 10000 | read (µs) | 0.363 | 0.526 |
| 10000 | neighbors (µs) | 7.73 | 3.42 |
| 10000 | move (µs) | 1.6 | 0.546 |
| 10000 | attribute (µs) | 1.31 | 0.421 |
| 10000 | add-node (µs) | 1.54 | 0.607 |
| 10000 | add-edge (µs) | 3.13 | 2.11 |
| 10000 | remove-edge (µs) | 3.89 | 2.14 |
| 10000 | remove-node (µs) | 25.5 | 6.91 |
| 100000 | load (ms) | 265 | 795 |
| 100000 | heap (MB) | 69.4 | 97.3 |
| 100000 | batch of 1,000 (ms) | 4.43 | 0.375 |
| 100000 | read (µs) | 0.71 | 0.617 |
| 100000 | neighbors (µs) | 13.8 | 4.92 |
| 100000 | move (µs) | 3.9 | 0.736 |
| 100000 | attribute (µs) | 3.06 | 0.435 |
| 100000 | add-node (µs) | 3.24 | 0.88 |
| 100000 | add-edge (µs) | 6.77 | 2.51 |
| 100000 | remove-edge (µs) | 7.47 | 3.63 |
| 100000 | remove-node (µs) | 40.7 | 13.7 |
| 1000000 | load (ms) | 4,361 | 11,261 |
| 1000000 | heap (MB) | 672 | 957 |
| 1000000 | batch of 1,000 (ms) | 4.6 | 0.794 |
| 1000000 | read (µs) | 1.05 | 1.22 |
| 1000000 | neighbors (µs) | 15.2 | 8.83 |
| 1000000 | move (µs) | 3.53 | 1.5 |
| 1000000 | attribute (µs) | 1.53 | 0.922 |
| 1000000 | add-node (µs) | 2.58 | 1.83 |
| 1000000 | add-edge (µs) | 7.68 | 4.5 |
| 1000000 | remove-edge (µs) | 7.04 | 6.3 |
| 1000000 | remove-node (µs) | 47.7 | 24.4 |

## layout-layered

| Case | Metric | graphspotlight | elk | dagre | graphviz |
| --- | --- | ---: | ---: | ---: | ---: |
| dag-100 | time (ms) | 31.8 | 50.7 | 28.3 | 15.3 |
| dag-100 | longest block (ms) | 28 |  |  |  |
| dag-100 | not repeatable | 0 | 0 | 0 | 0 |
| dag-100 | crossings | 45 | 69 | 81 | 48 |
| dag-100 | overlaps | 0 | 0 | 0 | 0 |
| dag-100 | throughNodes | 0 | 5 | 13 | 0 |
| dag-100 | stress | 0.171 | 0.241 | 0.308 | 0.17 |
| dag-100 | edgeLengthVariation | 0.673 | 0.84 | 0.82 | 0.683 |
| dag-100 | bendsPerEdge | 0.155 | 0.132 | 0.922 | 0.116 |
| dag-100 | areaPerNode | 7.95 | 22.3 | 15.3 | 8.94 |
| dag-100 | angularLoss | 0.491 | 0.492 | 0.458 | 0.418 |
| dag-1000 | time (ms) | 292 | 685 | 5,705 | 247 |
| dag-1000 | longest block (ms) | 280 |  |  |  |
| dag-1000 | not repeatable | 0 | 0 | 0 | 0 |
| dag-1000 | crossings | 775 | 1,610 | 2,556 | 1,000 |
| dag-1000 | overlaps | 0 | 0 | 0 | 0 |
| dag-1000 | throughNodes | 0 | 129 | 821 | 0 |
| dag-1000 | stress | 0.0798 | 0.167 | 0.413 | 0.116 |
| dag-1000 | edgeLengthVariation | 0.718 | 1.07 | 1.47 | 0.845 |
| dag-1000 | bendsPerEdge | 0.197 | 0.145 | 0.937 | 0.215 |
| dag-1000 | areaPerNode | 7.5 | 89.4 | 38.3 | 7.61 |
| dag-1000 | angularLoss | 0.475 | 0.546 | 0.406 | 0.448 |
| tree-1000 | time (ms) | 36.1 | 210 | 206 | 126 |
| tree-1000 | longest block (ms) | 40.6 |  |  |  |
| tree-1000 | not repeatable | 0 | 0 | 0 | 0 |
| tree-1000 | crossings | 0 | 0 | 0 | 0 |
| tree-1000 | overlaps | 0 | 0 | 0 | 0 |
| tree-1000 | throughNodes | 0 | 0 | 21 | 0 |
| tree-1000 | stress | 0.323 | 0.333 | 0.323 | 0.324 |
| tree-1000 | edgeLengthVariation | 3.65 | 3.34 | 3.48 | 3.81 |
| tree-1000 | bendsPerEdge | 0.0601 | 0 | 0.896 | 0.019 |
| tree-1000 | areaPerNode | 20.7 | 112 | 20.7 | 20 |
| tree-1000 | angularLoss | 0.669 | 0.641 | 0.567 | 0.644 |
| scale-free-100 | time (ms) | 83 | 98.3 | 65.2 | 40 |
| scale-free-100 | longest block (ms) | 81.8 |  |  |  |
| scale-free-100 | not repeatable | 0 | 0 | 0 | 0 |
| scale-free-100 | crossings | 442 | 667 | 1,034 | 450 |
| scale-free-100 | overlaps | 0 | 0 | 0 | 0 |
| scale-free-100 | throughNodes | 0 | 25 | 72 | 0 |
| scale-free-100 | stress | 0.265 | 0.28 | 0.329 | 0.332 |
| scale-free-100 | edgeLengthVariation | 0.892 | 0.847 | 0.755 | 0.973 |
| scale-free-100 | bendsPerEdge | 0.611 | 0.762 | 1.35 | 1.12 |
| scale-free-100 | areaPerNode | 28.7 | 69.8 | 68.4 | 74.3 |
| scale-free-100 | angularLoss | 0.681 | 0.535 | 0.665 | 0.603 |
| components-1000 | time (ms) | 172 | 320 | 719 | 224 |
| components-1000 | longest block (ms) | 164 |  |  |  |
| components-1000 | not repeatable | 0 | 0 | 0 | 0 |
| components-1000 | crossings | 1,209 | 1,549 | 2,340 | 1,174 |
| components-1000 | overlaps | 0 | 0 | 0 | 0 |
| components-1000 | throughNodes | 0 | 72 | 435 | 0 |
| components-1000 | stress | 0.321 | 0.357 | 0.393 | 0.347 |
| components-1000 | edgeLengthVariation | 1.39 | 1.81 | 1.8 | 1.63 |
| components-1000 | bendsPerEdge | 0.31 | 0.235 | 0.91 | 0.327 |
| components-1000 | areaPerNode | 22.6 | 72.9 | 52.7 | 49.7 |
| components-1000 | angularLoss | 0.582 | 0.542 | 0.39 | 0.532 |
| real-hono-imports | time (ms) | 245 | 278 | 196 | 181 |
| real-hono-imports | longest block (ms) | 233 |  |  |  |
| real-hono-imports | not repeatable | 0 | 0 | 0 | 0 |
| real-hono-imports | crossings | 2,840 | 5,793 | 5,018 | 2,856 |
| real-hono-imports | overlaps | 0 | 0 | 0 | 0 |
| real-hono-imports | throughNodes | 0 | 44 | 140 | 1 |
| real-hono-imports | stress | 0.295 | 0.289 | 0.326 | 0.3 |
| real-hono-imports | edgeLengthVariation | 1.09 | 0.838 | 0.881 | 1.05 |
| real-hono-imports | bendsPerEdge | 0.843 | 1.04 | 1.49 | 1.55 |
| real-hono-imports | areaPerNode | 39.2 | 112 | 67.9 | 68.7 |
| real-hono-imports | angularLoss | 0.823 | 0.792 | 0.716 | 0.789 |
| real-adventureworks | time (ms) | 39.6 | 50.1 | 19.1 | 11 |
| real-adventureworks | longest block (ms) | 37.9 |  |  |  |
| real-adventureworks | not repeatable | 0 | 0 | 0 | 0 |
| real-adventureworks | crossings | 33 | 74 | 138 | 38 |
| real-adventureworks | overlaps | 0 | 0 | 0 | 0 |
| real-adventureworks | throughNodes | 0 | 5 | 36 | 0 |
| real-adventureworks | stress | 0.265 | 0.307 | 0.4 | 0.229 |
| real-adventureworks | edgeLengthVariation | 1.1 | 0.975 | 0.893 | 0.833 |
| real-adventureworks | bendsPerEdge | 0.267 | 0.384 | 1.12 | 0.337 |
| real-adventureworks | areaPerNode | 20.1 | 30.9 | 16.2 | 14.6 |
| real-adventureworks | angularLoss | 0.615 | 0.601 | 0.576 | 0.576 |
| real-cra-packages | time (ms) | 32.7 | 42.2 | 16.5 | 9.97 |
| real-cra-packages | longest block (ms) | 32.2 |  |  |  |
| real-cra-packages | not repeatable | 0 | 0 | 0 | 0 |
| real-cra-packages | crossings | 29 | 29 | 46 | 26 |
| real-cra-packages | overlaps | 0 | 0 | 0 | 0 |
| real-cra-packages | throughNodes | 0 | 4 | 12 | 0 |
| real-cra-packages | stress | 0.276 | 0.278 | 0.347 | 0.309 |
| real-cra-packages | edgeLengthVariation | 0.822 | 0.91 | 1.05 | 0.98 |
| real-cra-packages | bendsPerEdge | 0.238 | 0.226 | 0.976 | 0.31 |
| real-cra-packages | areaPerNode | 9.93 | 15.4 | 15.1 | 12.2 |
| real-cra-packages | angularLoss | 0.601 | 0.532 | 0.424 | 0.543 |

## layout-tree

| Case | Metric | graphspotlight | elk | dagre |
| --- | --- | ---: | ---: | ---: |
| tree-100 | time (ms) | 1.5 | 27.2 | 14 |
| tree-100 | longest block (ms) | 1.17 |  |  |
| tree-100 | not repeatable | 0 | 0 | 0 |
| tree-100 | crossings | 0 | 0 | 0 |
| tree-100 | overlaps | 0 | 0 | 0 |
| tree-100 | throughNodes | 0 | 8 | 1 |
| tree-100 | stress | 0.299 | 0.3 | 0.299 |
| tree-100 | edgeLengthVariation | 1.52 | 1.61 | 1.37 |
| tree-100 | bendsPerEdge | 0 | 0 | 0.869 |
| tree-100 | areaPerNode | 10.6 | 5.97 | 14.2 |
| tree-100 | angularLoss | 0.617 | 0.68 | 0.661 |
| tree-1000 | time (ms) | 11.3 | 212 | 211 |
| tree-1000 | longest block (ms) | 8.87 |  |  |
| tree-1000 | not repeatable | 0 | 0 | 0 |
| tree-1000 | crossings | 0 | 0 | 0 |
| tree-1000 | overlaps | 0 | 0 | 0 |
| tree-1000 | throughNodes | 0 | 164 | 21 |
| tree-1000 | stress | 0.323 | 0.322 | 0.323 |
| tree-1000 | edgeLengthVariation | 3.29 | 3.85 | 3.48 |
| tree-1000 | bendsPerEdge | 1.76 | 0 | 0.896 |
| tree-1000 | areaPerNode | 15.4 | 8.43 | 20.7 |
| tree-1000 | angularLoss | 0.858 | 0.67 | 0.567 |
| tree-10000 | time (ms) | 134 |  |  |
| tree-10000 | longest block (ms) | 122 |  |  |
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
| tree-100 | time (ms) | 26.1 | 11.1 | 49.1 | 15.5 | 15.8 | 71 | 37.9 | 198 | 70.4 |
| tree-100 | longest block (ms) | 20.7 | 10.8 | 56.9 | 12.2 |  |  |  |  |  |
| tree-100 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| tree-100 | crossings | 3 | 14 | 36 | 3 | 6 | 36 | 13 | 17 | 7 |
| tree-100 | overlaps | 0 | 0 | 0 | 0 | 42 | 0 | 18 | 29 | 64 |
| tree-100 | throughNodes | 2 | 24 | 34 | 2 | 15 | 30 | 27 | 33 | 60 |
| tree-100 | stress | 0.124 | 0.0965 | 0.162 | 0.125 | 0.144 | 0.191 | 0.0966 | 0.175 | 0.166 |
| tree-100 | edgeLengthVariation | 0.582 | 0.175 | 0.365 | 0.821 | 0.832 | 0.561 | 0.163 | 0.309 | 1.03 |
| tree-100 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| tree-100 | areaPerNode | 19.8 | 9.08 | 4.55 | 31.6 | 12.2 | 4.1 | 6.81 | 5.33 | 15.4 |
| tree-100 | angularLoss | 0.499 | 0.657 | 0.574 | 0.472 | 0.52 | 0.535 | 0.647 | 0.645 | 0.621 |
| tree-1000 | time (ms) | 258 | 56.1 | 1,082 | 81.6 | 880 | 1,483 | 2,441 | 19,491 | 4,851 |
| tree-1000 | longest block (ms) | 20.3 | 12.8 | 1,051 | 12.8 |  |  |  |  |  |
| tree-1000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| tree-1000 | crossings | 146 | 14,959 | 1,131 | 175 | 208 | 1,298 | 2,489 | 975 | 41 |
| tree-1000 | overlaps | 0 | 0 | 0 | 0 | 753 | 87 | 1,449 | 661 | 1,428 |
| tree-1000 | throughNodes | 176 | 1,907 | 1,120 | 234 | 945 | 1,002 | 4,212 | 1,593 | 2,345 |
| tree-1000 | stress | 0.152 | 0.197 | 0.171 | 0.153 | 0.187 | 0.193 | 0.124 | 0.188 | 0.172 |
| tree-1000 | edgeLengthVariation | 0.882 | 0.815 | 0.532 | 1.17 | 1.35 | 0.824 | 0.301 | 0.432 | 2.11 |
| tree-1000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| tree-1000 | areaPerNode | 19.4 | 97.4 | 4.2 | 24.7 | 8.78 | 3.77 | 1.86 | 3.06 | 43.6 |
| tree-1000 | angularLoss | 0.542 | 0.82 | 0.681 | 0.569 | 0.599 | 0.649 | 0.737 | 0.692 | 0.789 |
| dag-100 | time (ms) | 26.6 | 10 | 50.4 | 14.4 | 16.4 | 70.3 | 35.2 | 186 | 76 |
| dag-100 | longest block (ms) | 20.4 | 9.79 | 62.2 | 12.3 |  |  |  |  |  |
| dag-100 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| dag-100 | crossings | 44 | 53 | 118 | 39 | 50 | 170 | 58 | 57 | 61 |
| dag-100 | overlaps | 0 | 0 | 0 | 0 | 25 | 0 | 9 | 24 | 34 |
| dag-100 | throughNodes | 11 | 23 | 50 | 16 | 26 | 76 | 32 | 51 | 54 |
| dag-100 | stress | 0.0806 | 0.0724 | 0.167 | 0.0903 | 0.109 | 0.205 | 0.0733 | 0.146 | 0.135 |
| dag-100 | edgeLengthVariation | 0.284 | 0.211 | 0.326 | 0.496 | 0.523 | 0.436 | 0.203 | 0.299 | 0.551 |
| dag-100 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| dag-100 | areaPerNode | 18 | 24.8 | 4.28 | 21.8 | 9.99 | 4.17 | 12.4 | 8.93 | 14.3 |
| dag-100 | angularLoss | 0.444 | 0.462 | 0.518 | 0.407 | 0.414 | 0.54 | 0.393 | 0.508 | 0.423 |
| dag-1000 | time (ms) | 280 | 35.4 | 1,011 | 87.7 | 892 | 1,439 | 2,820 | 16,431 | 10,895 |
| dag-1000 | longest block (ms) | 20.2 | 12.9 | 1,019 | 12.9 |  |  |  |  |  |
| dag-1000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| dag-1000 | crossings | 643 | 1,100 | 3,372 | 593 | 2,103 | 8,886 | 1,050 | 3,256 | 1,341 |
| dag-1000 | overlaps | 0 | 0 | 0 | 0 | 961 | 152 | 299 | 754 | 1,017 |
| dag-1000 | throughNodes | 321 | 691 | 1,728 | 431 | 2,922 | 3,069 | 1,064 | 2,978 | 2,598 |
| dag-1000 | stress | 0.0519 | 0.0411 | 0.144 | 0.0596 | 0.182 | 0.281 | 0.0349 | 0.18 | 0.12 |
| dag-1000 | edgeLengthVariation | 0.37 | 0.502 | 0.412 | 0.55 | 0.685 | 0.57 | 0.239 | 0.323 | 0.711 |
| dag-1000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| dag-1000 | areaPerNode | 11.4 | 27.1 | 4.12 | 14.5 | 2.98 | 3.74 | 7.1 | 3.83 | 6.74 |
| dag-1000 | angularLoss | 0.439 | 0.488 | 0.552 | 0.394 | 0.441 | 0.525 | 0.447 | 0.542 | 0.467 |
| scale-free-100 | time (ms) | 26.7 | 11.1 | 49.8 | 16.4 | 16 | 69.3 | 55.4 | 214 | 74.1 |
| scale-free-100 | longest block (ms) | 20.7 | 11.2 | 58.6 | 12.2 |  |  |  |  |  |
| scale-free-100 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| scale-free-100 | crossings | 421 | 561 | 519 | 413 | 367 | 750 | 558 | 592 | 428 |
| scale-free-100 | overlaps | 0 | 0 | 0 | 0 | 15 | 13 | 4 | 30 | 17 |
| scale-free-100 | throughNodes | 96 | 116 | 168 | 129 | 116 | 230 | 108 | 229 | 145 |
| scale-free-100 | stress | 0.131 | 0.116 | 0.148 | 0.139 | 0.143 | 0.158 | 0.113 | 0.136 | 0.149 |
| scale-free-100 | edgeLengthVariation | 0.362 | 0.313 | 0.316 | 0.433 | 0.496 | 0.294 | 0.281 | 0.237 | 0.463 |
| scale-free-100 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| scale-free-100 | areaPerNode | 10.9 | 9.24 | 4.2 | 5.53 | 7.86 | 5.4 | 11 | 3.28 | 7.46 |
| scale-free-100 | angularLoss | 0.556 | 0.623 | 0.544 | 0.518 | 0.553 | 0.611 | 0.625 | 0.606 | 0.536 |
| scale-free-1000 | time (ms) | 284 | 42.1 | 1,016 | 109 | 963 | 1,398 | 5,573 | 21,217 | 14,261 |
| scale-free-1000 | longest block (ms) | 20.5 | 13.3 | 1,039 | 13.4 |  |  |  |  |  |
| scale-free-1000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| scale-free-1000 | crossings | 61,813 | 223,256 | 63,564 | 162,962 | 59,700 | 66,844 | 95,932 | 81,528 | 58,245 |
| scale-free-1000 | overlaps | 0 | 0 | 0 | 0 | 2,685 | 199 | 1,256 | 3,017 | 2,632 |
| scale-free-1000 | throughNodes | 4,614 | 10,900 | 8,101 | 11,350 | 17,994 | 9,498 | 16,829 | 25,020 | 18,101 |
| scale-free-1000 | stress | 0.181 | 0.197 | 0.19 | 0.213 | 0.183 | 0.19 | 0.155 | 0.181 | 0.185 |
| scale-free-1000 | edgeLengthVariation | 0.491 | 0.522 | 0.477 | 0.526 | 0.522 | 0.471 | 0.453 | 0.273 | 0.524 |
| scale-free-1000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| scale-free-1000 | areaPerNode | 14.4 | 9.47 | 4.32 | 6.29 | 1.04 | 3.74 | 1.93 | 0.96 | 1.09 |
| scale-free-1000 | angularLoss | 0.496 | 0.738 | 0.499 | 0.707 | 0.519 | 0.515 | 0.702 | 0.66 | 0.518 |
| grid-100 | time (ms) | 27.3 | 11.3 | 44.9 | 16.5 | 16.2 | 63.4 | 24.1 | 176 | 74.1 |
| grid-100 | longest block (ms) | 20.6 | 11 | 55 | 12.3 |  |  |  |  |  |
| grid-100 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| grid-100 | crossings | 0 | 0 | 113 | 0 | 0 | 212 | 0 | 7 | 0 |
| grid-100 | overlaps | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 0 |
| grid-100 | throughNodes | 0 | 0 | 31 | 0 | 0 | 95 | 0 | 1 | 0 |
| grid-100 | stress | 0.0192 | 0.0164 | 0.164 | 0.0263 | 0.0251 | 0.224 | 0.0164 | 0.024 | 0.0471 |
| grid-100 | edgeLengthVariation | 0.0843 | 0.0161 | 0.26 | 0.224 | 0.215 | 0.33 | 0.0134 | 0.0895 | 0.34 |
| grid-100 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| grid-100 | areaPerNode | 27.8 | 21.9 | 5.58 | 10.9 | 34.5 | 6.22 | 36.9 | 11.5 | 33.8 |
| grid-100 | angularLoss | 0.18 | 0.108 | 0.64 | 0.205 | 0.188 | 0.661 | 0.106 | 0.234 | 0.24 |
| grid-1000 | time (ms) | 255 | 23.2 | 910 | 80 | 834 | 1,241 | 992 | 15,697 | 12,752 |
| grid-1000 | longest block (ms) | 20.3 | 12.9 | 879 | 12.9 |  |  |  |  |  |
| grid-1000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| grid-1000 | crossings | 0 | 0 | 3,752 | 0 | 2,240 | 9,151 | 0 | 1,520 | 901 |
| grid-1000 | overlaps | 0 | 0 | 0 | 0 | 69 | 64 | 0 | 43 | 146 |
| grid-1000 | throughNodes | 0 | 0 | 1,060 | 0 | 629 | 2,176 | 0 | 519 | 466 |
| grid-1000 | stress | 0.017 | 0.0135 | 0.24 | 0.0198 | 0.21 | 0.334 | 0.0121 | 0.135 | 0.114 |
| grid-1000 | edgeLengthVariation | 0.0859 | 0.103 | 0.372 | 0.16 | 0.526 | 0.436 | 0.0123 | 0.226 | 0.494 |
| grid-1000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| grid-1000 | areaPerNode | 29.6 | 25.8 | 5.83 | 10.4 | 12.5 | 8.45 | 69.8 | 6.42 | 27 |
| grid-1000 | angularLoss | 0.157 | 0.308 | 0.562 | 0.186 | 0.429 | 0.584 | 0.0485 | 0.46 | 0.311 |
| dense-100 | time (ms) | 30.9 | 12.8 | 59.1 | 18.5 | 20.2 | 68.8 | 87 | 256 | 102 |
| dense-100 | longest block (ms) | 21.1 | 11.8 | 62.5 | 12.3 |  |  |  |  |  |
| dense-100 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| dense-100 | crossings | 60,438 | 71,121 | 67,845 | 68,605 | 60,661 | 83,905 | 66,700 | 66,622 | 60,459 |
| dense-100 | overlaps | 0 | 0 | 0 | 0 | 57 | 6 | 57 | 259 | 52 |
| dense-100 | throughNodes | 1,570 | 1,790 | 2,270 | 2,088 | 2,934 | 3,619 | 2,807 | 6,601 | 2,936 |
| dense-100 | stress | 0.193 | 0.211 | 0.208 | 0.207 | 0.195 | 0.224 | 0.19 | 0.196 | 0.198 |
| dense-100 | edgeLengthVariation | 0.478 | 0.463 | 0.452 | 0.467 | 0.47 | 0.44 | 0.419 | 0.398 | 0.481 |
| dense-100 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| dense-100 | areaPerNode | 5.71 | 6.33 | 3.71 | 4.82 | 2.12 | 1.85 | 2.6 | 0.859 | 2.2 |
| dense-100 | angularLoss | 0.957 | 0.963 | 0.95 | 0.958 | 0.966 | 0.966 | 0.965 | 0.971 | 0.959 |
| dense-1000 | time (ms) | 317 | 50.1 | 1,131 | 130 | 955 | 1,561 | 4,723 | 22,322 | 16,277 |
| dense-1000 | longest block (ms) | 20.2 | 13.6 | 1,123 | 13.7 |  |  |  |  |  |
| dense-1000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| dense-1000 | crossings | 5,737,530 | 9,808,680 | 6,085,980 | 8,815,440 | 5,616,440 | 6,762,060 | 6,611,440 | 6,527,660 | 5,598,360 |
| dense-1000 | overlaps | 0 | 0 | 0 | 0 | 10,003 | 774 | 4,760 | 14,344 | 9,785 |
| dense-1000 | throughNodes | 64,684 | 76,898 | 92,192 | 90,242 | 367,526 | 124,644 | 246,166 | 501,612 | 363,992 |
| dense-1000 | stress | 0.213 | 0.242 | 0.22 | 0.241 | 0.211 | 0.216 | 0.207 | 0.217 | 0.212 |
| dense-1000 | edgeLengthVariation | 0.507 | 0.485 | 0.489 | 0.493 | 0.52 | 0.493 | 0.49 | 0.408 | 0.52 |
| dense-1000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| dense-1000 | areaPerNode | 6.37 | 8.76 | 3.35 | 5.9 | 0.288 | 1.76 | 0.567 | 0.228 | 0.314 |
| dense-1000 | angularLoss | 0.96 | 0.968 | 0.958 | 0.967 | 0.96 | 0.961 | 0.965 | 0.977 | 0.957 |
| clustered-100 | time (ms) | 27.1 | 11.6 | 46.3 | 16 | 15.4 | 59.4 | 37.7 | 194 | 79.6 |
| clustered-100 | longest block (ms) | 20.7 | 11.5 | 51.7 | 12.2 |  |  |  |  |  |
| clustered-100 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| clustered-100 | crossings | 96 | 141 | 197 | 95 | 107 | 192 | 140 | 154 | 113 |
| clustered-100 | overlaps | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 1 | 0 |
| clustered-100 | throughNodes | 25 | 38 | 56 | 44 | 29 | 75 | 25 | 41 | 38 |
| clustered-100 | stress | 0.0478 | 0.0345 | 0.196 | 0.0591 | 0.105 | 0.145 | 0.0343 | 0.0954 | 0.195 |
| clustered-100 | edgeLengthVariation | 0.27 | 0.221 | 0.277 | 0.398 | 0.476 | 0.266 | 0.217 | 0.253 | 0.721 |
| clustered-100 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| clustered-100 | areaPerNode | 42.6 | 20 | 5.31 | 14.9 | 38.4 | 7.76 | 44.8 | 7.79 | 54.2 |
| clustered-100 | angularLoss | 0.593 | 0.63 | 0.657 | 0.611 | 0.631 | 0.661 | 0.628 | 0.617 | 0.645 |
| clustered-1000 | time (ms) | 271 | 31 | 982 | 87.6 | 902 | 1,405 | 1,980 | 18,401 | 12,985 |
| clustered-1000 | longest block (ms) | 20.3 | 13.1 | 988 | 13 |  |  |  |  |  |
| clustered-1000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| clustered-1000 | crossings | 1,696 | 4,130 | 5,094 | 1,668 | 2,353 | 6,748 | 3,329 | 4,373 | 1,726 |
| clustered-1000 | overlaps | 0 | 0 | 0 | 0 | 93 | 81 | 57 | 291 | 373 |
| clustered-1000 | throughNodes | 375 | 968 | 1,392 | 663 | 834 | 1,757 | 838 | 1,847 | 1,336 |
| clustered-1000 | stress | 0.0485 | 0.043 | 0.262 | 0.0497 | 0.279 | 0.305 | 0.0366 | 0.255 | 0.17 |
| clustered-1000 | edgeLengthVariation | 0.432 | 0.542 | 0.544 | 0.606 | 0.956 | 0.681 | 0.309 | 0.343 | 1.09 |
| clustered-1000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| clustered-1000 | areaPerNode | 34.9 | 21.4 | 5.47 | 14.5 | 18.2 | 8.23 | 26.2 | 3.76 | 48.6 |
| clustered-1000 | angularLoss | 0.63 | 0.712 | 0.681 | 0.623 | 0.645 | 0.685 | 0.694 | 0.7 | 0.678 |
| components-100 | time (ms) | 26.1 | 2.58 | 50 | 6.15 | 15.8 | 60.2 | 18.4 | 69.3 | 75.8 |
| components-100 | longest block (ms) | 20.5 | 2.28 | 56.6 | 5.83 |  |  |  |  |  |
| components-100 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| components-100 | crossings | 2 | 4 | 21 | 2 | 2 | 30 | 5 | 18 | 2 |
| components-100 | overlaps | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 | 0 |
| components-100 | throughNodes | 1 | 1 | 8 | 2 | 0 | 17 | 1 | 4 | 2 |
| components-100 | stress | 0.0484 | 0.0317 | 0.138 | 0.1 | 0.109 | 0.0783 | 0.0333 | 0.0804 | 0.167 |
| components-100 | edgeLengthVariation | 0.216 | 0.124 | 0.17 | 0.474 | 0.497 | 0.211 | 0.129 | 0.186 | 0.614 |
| components-100 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| components-100 | areaPerNode | 77.4 | 59.5 | 5.54 | 41.7 | 114 | 8.63 | 47.2 | 14.1 | 257 |
| components-100 | angularLoss | 0.341 | 0.327 | 0.522 | 0.315 | 0.31 | 0.457 | 0.335 | 0.404 | 0.369 |
| components-1000 | time (ms) | 467 | 154 | 991 | 209 | 837 | 1,384 | 791 | 4,611 | 9,726 |
| components-1000 | longest block (ms) | 44.5 | 13.3 | 948 | 14.2 |  |  |  |  |  |
| components-1000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| components-1000 | crossings | 549 | 806 | 1,056 | 505 | 629 | 1,169 | 840 | 1,020 | 487 |
| components-1000 | overlaps | 0 | 0 | 0 | 0 | 14 | 26 | 30 | 78 | 154 |
| components-1000 | throughNodes | 122 | 301 | 347 | 184 | 141 | 429 | 258 | 457 | 302 |
| components-1000 | stress | 0.124 | 0.0989 | 0.154 | 0.138 | 0.168 | 0.157 | 0.0989 | 0.134 | 0.168 |
| components-1000 | edgeLengthVariation | 0.558 | 0.249 | 0.439 | 0.931 | 1.03 | 0.523 | 0.228 | 0.292 | 1.19 |
| components-1000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| components-1000 | areaPerNode | 41.3 | 42.4 | 5.81 | 17.7 | 47.6 | 9.33 | 26.1 | 11.7 | 942 |
| components-1000 | angularLoss | 0.383 | 0.384 | 0.494 | 0.384 | 0.385 | 0.448 | 0.393 | 0.432 | 0.454 |
| clustered-10000 | time (ms) | 352 | 377 | 18,703 | 1,055 | 15,648 | 25,929 |  |  |  |
| clustered-10000 | longest block (ms) | 21.6 | 21.8 | 18,195 | 22.1 |  |  |  |  |  |
| clustered-10000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 |  |  |  |
| clustered-10000 | crossings | 27,642 | 78,881 | 180,026 | 24,383 | 150,162 | 319,937 |  |  |  |
| clustered-10000 | overlaps | 0 | 0 | 0 | 0 | 12,879 | 702 |  |  |  |
| clustered-10000 | throughNodes | 6,785 | 15,965 | 33,377 | 11,081 | 68,478 | 43,530 |  |  |  |
| clustered-10000 | stress | 0.0799 | 0.0187 | 0.636 | 0.261 | 0.683 | 0.706 |  |  |  |
| clustered-10000 | edgeLengthVariation | 0.654 | 1.05 | 0.913 | 0.855 | 1.22 | 1.04 |  |  |  |
| clustered-10000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 |  |  |  |
| clustered-10000 | areaPerNode | 79.1 | 89.6 | 5.86 | 11.6 | 3.15 | 9.01 |  |  |  |
| clustered-10000 | angularLoss | 0.692 | 0.749 | 0.701 | 0.702 | 0.711 | 0.708 |  |  |  |
| scale-free-10000 | time (ms) | 322 | 1,029 | 20,233 | 1,831 | 15,749 | 26,711 |  |  |  |
| scale-free-10000 | longest block (ms) | 21.7 | 82.9 | 19,826 | 59.3 |  |  |  |  |  |
| scale-free-10000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 |  |  |  |
| scale-free-10000 | crossings | 7,286,600 | 35,855,600 | 6,598,860 | 27,207,600 | 6,416,230 | 6,509,170 |  |  |  |
| scale-free-10000 | overlaps | 0 | 0 | 0 | 0 | 293,413 | 2,315 |  |  |  |
| scale-free-10000 | throughNodes | 205,868 | 450,290 | 296,530 | 460,185 | 2,163,010 | 328,744 |  |  |  |
| scale-free-10000 | stress | 0.198 | 0.212 | 0.188 | 0.228 | 0.183 | 0.18 |  |  |  |
| scale-free-10000 | edgeLengthVariation | 0.555 | 0.5 | 0.52 | 0.509 | 0.532 | 0.525 |  |  |  |
| scale-free-10000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 |  |  |  |
| scale-free-10000 | areaPerNode | 12.2 | 13.9 | 4.96 | 9.84 | 0.115 | 4.16 |  |  |  |
| scale-free-10000 | angularLoss | 0.51 | 0.759 | 0.493 | 0.743 | 0.521 | 0.496 |  |  |  |
| grid-10000 | time (ms) | 280 | 254 | 11,617 | 1,010 | 14,336 | 23,969 |  |  |  |
| grid-10000 | longest block (ms) | 20.4 | 21.2 | 11,662 | 21.4 |  |  |  |  |  |
| grid-10000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 |  |  |  |
| grid-10000 | crossings | 63 | 0 | 71,085 | 0 | 273,754 | 1,064,550 |  |  |  |
| grid-10000 | overlaps | 0 | 0 | 0 | 0 | 16,203 | 823 |  |  |  |
| grid-10000 | throughNodes | 63 | 0 | 17,947 | 0 | 111,268 | 86,621 |  |  |  |
| grid-10000 | stress | 0.018 | 0.0123 | 0.354 | 0.0222 | 0.485 | 0.513 |  |  |  |
| grid-10000 | edgeLengthVariation | 0.173 | 0.113 | 0.518 | 0.147 | 0.538 | 0.564 |  |  |  |
| grid-10000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 |  |  |  |
| grid-10000 | areaPerNode | 46.4 | 22.5 | 5.83 | 9.83 | 1.52 | 8.71 |  |  |  |
| grid-10000 | angularLoss | 0.249 | 0.278 | 0.45 | 0.188 | 0.576 | 0.658 |  |  |  |
| scale-free-100000 | time (ms) | 2,585 |  |  |  |  |  |  |  |  |
| scale-free-100000 | longest block (ms) | 34.5 |  |  |  |  |  |  |  |  |
| scale-free-100000 | not repeatable | 0 |  |  |  |  |  |  |  |  |
| scale-free-100000 | crossings | 741,042,000 |  |  |  |  |  |  |  |  |
| scale-free-100000 | overlaps | 492 |  |  |  |  |  |  |  |  |
| scale-free-100000 | throughNodes | 7,873,260 |  |  |  |  |  |  |  |  |
| scale-free-100000 | stress | 0.201 |  |  |  |  |  |  |  |  |
| scale-free-100000 | edgeLengthVariation | 0.608 |  |  |  |  |  |  |  |  |
| scale-free-100000 | bendsPerEdge | 0 |  |  |  |  |  |  |  |  |
| scale-free-100000 | areaPerNode | 8.6 |  |  |  |  |  |  |  |  |
| scale-free-100000 | angularLoss | 0.521 |  |  |  |  |  |  |  |  |
| clustered-100000 | time (ms) | 3,004 | 6,233 |  | 14,119 |  |  |  |  |  |
| clustered-100000 | longest block (ms) | 33.9 | 154 |  | 159 |  |  |  |  |  |
| clustered-100000 | not repeatable | 0 | 0 |  | 0 |  |  |  |  |  |
| clustered-100000 | crossings | 340,777 | 912,210 |  | 322,919 |  |  |  |  |  |
| clustered-100000 | overlaps | 0 | 0 |  | 0 |  |  |  |  |  |
| clustered-100000 | throughNodes | 83,826 | 168,114 |  | 155,114 |  |  |  |  |  |
| clustered-100000 | stress | 0.181 | 0.0099 |  | 0.602 |  |  |  |  |  |
| clustered-100000 | edgeLengthVariation | 0.784 | 1.34 |  | 0.956 |  |  |  |  |  |
| clustered-100000 | bendsPerEdge | 0 | 0 |  | 0 |  |  |  |  |  |
| clustered-100000 | areaPerNode | 559 | 1,919 |  | 16.5 |  |  |  |  |  |
| clustered-100000 | angularLoss | 0.709 | 0.76 |  | 0.725 |  |  |  |  |  |
| real-hono-imports | time (ms) | 57.6 | 31.3 | 114 | 42.5 | 38.7 | 147 | 145 | 601 | 799 |
| real-hono-imports | longest block (ms) | 21.6 | 12.7 | 145 | 12.6 |  |  |  |  |  |
| real-hono-imports | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| real-hono-imports | crossings | 1,890 | 2,207 | 2,866 | 1,815 | 1,761 | 3,468 | 2,740 | 2,692 | 1,683 |
| real-hono-imports | overlaps | 0 | 0 | 0 | 0 | 144 | 0 | 158 | 152 | 157 |
| real-hono-imports | throughNodes | 339 | 450 | 585 | 392 | 780 | 562 | 1,197 | 1,115 | 979 |
| real-hono-imports | stress | 0.118 | 0.0971 | 0.138 | 0.128 | 0.135 | 0.165 | 0.096 | 0.153 | 0.203 |
| real-hono-imports | edgeLengthVariation | 0.477 | 0.371 | 0.44 | 0.571 | 0.588 | 0.521 | 0.37 | 0.412 | 0.72 |
| real-hono-imports | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| real-hono-imports | areaPerNode | 8.21 | 8.42 | 4.43 | 10.8 | 4.58 | 4.06 | 3.06 | 2.6 | 6.11 |
| real-hono-imports | angularLoss | 0.767 | 0.8 | 0.797 | 0.748 | 0.762 | 0.79 | 0.846 | 0.859 | 0.755 |
| real-adventureworks | time (ms) | 17.3 | 5.68 | 39.9 | 11.6 | 8.58 | 53.5 | 38.2 | 133 | 41 |
| real-adventureworks | longest block (ms) | 16.7 | 7.79 | 36.7 | 9.08 |  |  |  |  |  |
| real-adventureworks | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| real-adventureworks | crossings | 14 | 25 | 45 | 14 | 16 | 93 | 25 | 36 | 19 |
| real-adventureworks | overlaps | 0 | 0 | 0 | 0 | 16 | 0 | 11 | 19 | 21 |
| real-adventureworks | throughNodes | 10 | 15 | 22 | 16 | 24 | 52 | 21 | 43 | 39 |
| real-adventureworks | stress | 0.0683 | 0.0553 | 0.119 | 0.0756 | 0.0878 | 0.222 | 0.0564 | 0.139 | 0.108 |
| real-adventureworks | edgeLengthVariation | 0.285 | 0.211 | 0.358 | 0.481 | 0.498 | 0.506 | 0.209 | 0.276 | 0.57 |
| real-adventureworks | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| real-adventureworks | areaPerNode | 13.9 | 12.3 | 4.99 | 21.5 | 10 | 4.06 | 8.22 | 6 | 14.3 |
| real-adventureworks | angularLoss | 0.426 | 0.413 | 0.539 | 0.418 | 0.375 | 0.504 | 0.457 | 0.514 | 0.403 |
| real-cra-packages | time (ms) | 15.3 | 4.99 | 31.3 | 10.3 | 7.15 | 41.6 | 17.1 | 91 | 34.1 |
| real-cra-packages | longest block (ms) | 14.9 | 4.66 | 40.9 | 10.8 |  |  |  |  |  |
| real-cra-packages | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| real-cra-packages | crossings | 26 | 39 | 63 | 22 | 17 | 77 | 32 | 50 | 26 |
| real-cra-packages | overlaps | 0 | 0 | 0 | 0 | 19 | 0 | 8 | 15 | 25 |
| real-cra-packages | throughNodes | 15 | 20 | 36 | 14 | 24 | 38 | 22 | 39 | 50 |
| real-cra-packages | stress | 0.104 | 0.0692 | 0.148 | 0.107 | 0.114 | 0.202 | 0.0711 | 0.152 | 0.146 |
| real-cra-packages | edgeLengthVariation | 0.375 | 0.222 | 0.367 | 0.624 | 0.636 | 0.505 | 0.243 | 0.312 | 0.737 |
| real-cra-packages | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| real-cra-packages | areaPerNode | 12.9 | 10.6 | 4.37 | 20.1 | 8.61 | 4.1 | 9.58 | 5.3 | 11 |
| real-cra-packages | angularLoss | 0.516 | 0.506 | 0.599 | 0.505 | 0.48 | 0.585 | 0.512 | 0.654 | 0.515 |
| real-graphspotlight-files | time (ms) | 198 | 143 | 283 | 179 | 161 | 412 | 615 | 1,954 | 2,593 |
| real-graphspotlight-files | longest block (ms) | 21 | 13.6 | 276 | 13.8 |  |  |  |  |  |
| real-graphspotlight-files | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| real-graphspotlight-files | crossings | 14,311 | 60,291 | 21,291 | 15,908 | 15,371 | 17,423 | 27,962 | 25,642 | 13,497 |
| real-graphspotlight-files | overlaps | 0 | 0 | 0 | 0 | 212 | 43 | 494 | 462 | 273 |
| real-graphspotlight-files | throughNodes | 1,162 | 2,966 | 2,362 | 1,838 | 2,167 | 2,280 | 4,707 | 5,443 | 2,560 |
| real-graphspotlight-files | stress | 0.15 | 0.153 | 0.17 | 0.154 | 0.173 | 0.155 | 0.112 | 0.135 | 0.179 |
| real-graphspotlight-files | edgeLengthVariation | 0.669 | 0.525 | 0.588 | 0.631 | 0.836 | 0.612 | 0.439 | 0.492 | 0.863 |
| real-graphspotlight-files | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| real-graphspotlight-files | areaPerNode | 17 | 9.4 | 4.5 | 8.22 | 10.3 | 6.79 | 3.03 | 2.11 | 7.41 |
| real-graphspotlight-files | angularLoss | 0.824 | 0.862 | 0.84 | 0.819 | 0.821 | 0.831 | 0.879 | 0.884 | 0.821 |

## routing

| Case | Metric | graphspotlight | graphspotlight-separate | elk |
| --- | --- | ---: | ---: | ---: |
| dag-100 | time (ms) | 9.76 | 11 |  |
| dag-100 | time again (ms) | 1.05 | 1.39 |  |
| dag-100 | time after a drag (ms) | 1.77 | 1.59 |  |
| dag-100 | without a way | 0 | 0 |  |
| dag-100 | sharedLength | 0 | 0 |  |
| dag-100 | joinedLength | 0.0824 | 0 |  |
| dag-100 | crossings | 43 | 43 |  |
| dag-100 | overlaps | 0 | 0 |  |
| dag-100 | throughNodes | 0 | 0 |  |
| dag-100 | stress | 0.0806 | 0.0806 |  |
| dag-100 | edgeLengthVariation | 0.313 | 0.33 |  |
| dag-100 | bendsPerEdge | 1.43 | 0.853 |  |
| dag-100 | areaPerNode | 18 | 18 |  |
| dag-100 | angularLoss | 0.574 | 0.463 |  |
| dag-500 | time (ms) | 56.1 | 61.8 |  |
| dag-500 | time again (ms) | 6.08 | 6.32 |  |
| dag-500 | time after a drag (ms) | 5.88 | 7.67 |  |
| dag-500 | without a way | 0 | 0 |  |
| dag-500 | sharedLength | 0 | 0 |  |
| dag-500 | joinedLength | 0.0916 | 0 |  |
| dag-500 | crossings | 324 | 334 |  |
| dag-500 | overlaps | 0 | 0 |  |
| dag-500 | throughNodes | 0 | 0 |  |
| dag-500 | stress | 0.0532 | 0.0532 |  |
| dag-500 | edgeLengthVariation | 0.364 | 0.379 |  |
| dag-500 | bendsPerEdge | 1.49 | 1.01 |  |
| dag-500 | areaPerNode | 13 | 13 |  |
| dag-500 | angularLoss | 0.571 | 0.447 |  |
| clustered-1000 | time (ms) | 225 | 256 |  |
| clustered-1000 | time again (ms) | 20.6 | 19.9 |  |
| clustered-1000 | time after a drag (ms) | 13.6 | 14.4 |  |
| clustered-1000 | without a way | 0 | 0 |  |
| clustered-1000 | sharedLength | 0 | 0 |  |
| clustered-1000 | joinedLength | 0.17 | 0 |  |
| clustered-1000 | crossings | 1,626 | 1,591 |  |
| clustered-1000 | overlaps | 0 | 0 |  |
| clustered-1000 | throughNodes | 0 | 0 |  |
| clustered-1000 | stress | 0.0485 | 0.0485 |  |
| clustered-1000 | edgeLengthVariation | 0.453 | 0.462 |  |
| clustered-1000 | bendsPerEdge | 1.41 | 1.1 |  |
| clustered-1000 | areaPerNode | 34.9 | 34.9 |  |
| clustered-1000 | angularLoss | 0.774 | 0.434 |  |
| clustered-10000 | time (ms) | 3,609 | 4,407 |  |
| clustered-10000 | time again (ms) | 245 | 260 |  |
| clustered-10000 | time after a drag (ms) | 161 | 170 |  |
| clustered-10000 | without a way | 0 | 0 |  |
| clustered-10000 | sharedLength | 0.000229 | 0.0000883 |  |
| clustered-10000 | joinedLength | 0.187 | 0 |  |
| clustered-10000 | crossings | 24,160 | 23,909 |  |
| clustered-10000 | overlaps | 0 | 0 |  |
| clustered-10000 | throughNodes | 0 | 0 |  |
| clustered-10000 | stress | 0.0799 | 0.0799 |  |
| clustered-10000 | edgeLengthVariation | 0.653 | 0.663 |  |
| clustered-10000 | bendsPerEdge | 1.54 | 1.27 |  |
| clustered-10000 | areaPerNode | 79.1 | 79.1 |  |
| clustered-10000 | angularLoss | 0.799 | 0.474 |  |
| grid-1000 | time (ms) | 111 | 157 |  |
| grid-1000 | time again (ms) | 19 | 17.8 |  |
| grid-1000 | time after a drag (ms) | 10.7 | 12 |  |
| grid-1000 | without a way | 0 | 0 |  |
| grid-1000 | sharedLength | 0 | 0 |  |
| grid-1000 | joinedLength | 0.215 | 0 |  |
| grid-1000 | crossings | 2 | 0 |  |
| grid-1000 | overlaps | 0 | 0 |  |
| grid-1000 | throughNodes | 0 | 0 |  |
| grid-1000 | stress | 0.017 | 0.017 |  |
| grid-1000 | edgeLengthVariation | 0.0917 | 0.0916 |  |
| grid-1000 | bendsPerEdge | 1 | 1.02 |  |
| grid-1000 | areaPerNode | 29.6 | 29.6 |  |
| grid-1000 | angularLoss | 0.95 | 0.46 |  |
| real-hono-imports | time (ms) | 124 | 150 |  |
| real-hono-imports | time again (ms) | 5.34 | 4.22 |  |
| real-hono-imports | time after a drag (ms) | 8.44 | 10.1 |  |
| real-hono-imports | without a way | 0 | 0 |  |
| real-hono-imports | sharedLength | 0.00342 | 0.00897 |  |
| real-hono-imports | joinedLength | 0.855 | 0.00288 |  |
| real-hono-imports | crossings | 1,992 | 2,022 |  |
| real-hono-imports | overlaps | 0 | 0 |  |
| real-hono-imports | throughNodes | 0 | 0 |  |
| real-hono-imports | stress | 0.118 | 0.118 |  |
| real-hono-imports | edgeLengthVariation | 0.571 | 0.594 |  |
| real-hono-imports | bendsPerEdge | 2.78 | 2.24 |  |
| real-hono-imports | areaPerNode | 8.21 | 8.21 |  |
| real-hono-imports | angularLoss | 0.864 | 0.703 |  |
| real-adventureworks | time (ms) | 10 | 11.5 |  |
| real-adventureworks | time again (ms) | 1.06 | 1.1 |  |
| real-adventureworks | time after a drag (ms) | 3.57 | 6.05 |  |
| real-adventureworks | without a way | 0 | 0 |  |
| real-adventureworks | sharedLength | 0 | 0 |  |
| real-adventureworks | joinedLength | 0.184 | 0 |  |
| real-adventureworks | crossings | 13 | 13 |  |
| real-adventureworks | overlaps | 0 | 0 |  |
| real-adventureworks | throughNodes | 0 | 0 |  |
| real-adventureworks | stress | 0.0683 | 0.0683 |  |
| real-adventureworks | edgeLengthVariation | 0.305 | 0.325 |  |
| real-adventureworks | bendsPerEdge | 1.53 | 0.953 |  |
| real-adventureworks | areaPerNode | 13.9 | 13.9 |  |
| real-adventureworks | angularLoss | 0.535 | 0.429 |  |
| real-graphspotlight-files | time (ms) | 609 | 970 |  |
| real-graphspotlight-files | time again (ms) | 15.8 | 15.6 |  |
| real-graphspotlight-files | time after a drag (ms) | 14.1 | 26.2 |  |
| real-graphspotlight-files | without a way | 0 | 0 |  |
| real-graphspotlight-files | sharedLength | 0.00321 | 0.0056 |  |
| real-graphspotlight-files | joinedLength | 2.9 | 0.0145 |  |
| real-graphspotlight-files | crossings | 12,645 | 12,863 |  |
| real-graphspotlight-files | overlaps | 0 | 0 |  |
| real-graphspotlight-files | throughNodes | 0 | 0 |  |
| real-graphspotlight-files | stress | 0.15 | 0.15 |  |
| real-graphspotlight-files | edgeLengthVariation | 0.68 | 0.693 |  |
| real-graphspotlight-files | bendsPerEdge | 2.67 | 2.5 |  |
| real-graphspotlight-files | areaPerNode | 17 | 17 |  |
| real-graphspotlight-files | angularLoss | 0.895 | 0.746 |  |
| dag-100, nodes from ELK | time (ms) | 8.07 | 10.2 |  |
| dag-100, nodes from ELK | time again (ms) | 0.957 | 1.59 |  |
| dag-100, nodes from ELK | time after a drag (ms) | 1.61 | 2.85 |  |
| dag-100, nodes from ELK | without a way | 0 | 0 | 0 |
| dag-100, nodes from ELK | sharedLength | 0.000502 | 0 | 0 |
| dag-100, nodes from ELK | joinedLength | 0.093 | 0 | 0 |
| dag-100, nodes from ELK | crossings | 80 | 71 | 69 |
| dag-100, nodes from ELK | overlaps | 0 | 0 | 0 |
| dag-100, nodes from ELK | throughNodes | 0 | 0 | 0 |
| dag-100, nodes from ELK | stress | 0.32 | 0.32 | 0.32 |
| dag-100, nodes from ELK | edgeLengthVariation | 1.14 | 1.17 | 1.16 |
| dag-100, nodes from ELK | bendsPerEdge | 1.53 | 1.02 | 1.19 |
| dag-100, nodes from ELK | areaPerNode | 16.6 | 16.6 | 16.6 |
| dag-100, nodes from ELK | angularLoss | 0.522 | 0.38 | 0.224 |
| dag-500, nodes from ELK | time (ms) | 70.5 | 69.9 |  |
| dag-500, nodes from ELK | time again (ms) | 6.32 | 6.56 |  |
| dag-500, nodes from ELK | time after a drag (ms) | 4.57 | 4.78 |  |
| dag-500, nodes from ELK | without a way | 0 | 0 | 0 |
| dag-500, nodes from ELK | sharedLength | 0.000216 | 0 | 0 |
| dag-500, nodes from ELK | joinedLength | 0.18 | 0 | 0 |
| dag-500, nodes from ELK | crossings | 1,067 | 1,044 | 855 |
| dag-500, nodes from ELK | overlaps | 0 | 0 | 0 |
| dag-500, nodes from ELK | throughNodes | 0 | 0 | 0 |
| dag-500, nodes from ELK | stress | 0.356 | 0.356 | 0.356 |
| dag-500, nodes from ELK | edgeLengthVariation | 1.36 | 1.36 | 1.37 |
| dag-500, nodes from ELK | bendsPerEdge | 1.68 | 1.28 | 1.32 |
| dag-500, nodes from ELK | areaPerNode | 29.9 | 29.9 | 29.9 |
| dag-500, nodes from ELK | angularLoss | 0.677 | 0.466 | 0.242 |
| real-hono-imports, nodes from ELK | time (ms) | 95.6 | 127 |  |
| real-hono-imports, nodes from ELK | time again (ms) | 4.5 | 4.37 |  |
| real-hono-imports, nodes from ELK | time after a drag (ms) | 6.69 | 10.2 |  |
| real-hono-imports, nodes from ELK | without a way | 0 | 0 | 0 |
| real-hono-imports, nodes from ELK | sharedLength | 0.000154 | 0 | 0 |
| real-hono-imports, nodes from ELK | joinedLength | 1.48 | 0 | 0 |
| real-hono-imports, nodes from ELK | crossings | 4,536 | 4,752 | 5,779 |
| real-hono-imports, nodes from ELK | overlaps | 0 | 0 | 0 |
| real-hono-imports, nodes from ELK | throughNodes | 0 | 0 | 0 |
| real-hono-imports, nodes from ELK | stress | 0.312 | 0.312 | 0.312 |
| real-hono-imports, nodes from ELK | edgeLengthVariation | 0.769 | 0.772 | 0.82 |
| real-hono-imports, nodes from ELK | bendsPerEdge | 1.86 | 2.2 | 2.75 |
| real-hono-imports, nodes from ELK | areaPerNode | 65.5 | 65.5 | 65.5 |
| real-hono-imports, nodes from ELK | angularLoss | 0.886 | 0.6 | 0.545 |

## stability

| Case | Metric | graphspotlight |
| --- | --- | ---: |
| automatic clustered-1000 | time (ms) | 38.1 |
| automatic clustered-1000 | meanMove (edges) | 0.0713 |
| automatic clustered-1000 | p95Move (edges) | 0.311 |
| automatic clustered-1000 | maxMove (edges) | 8.71 |
| automatic clustered-1000 | stress against fresh | 1.65 |
| automatic clustered-1000 | crossings against fresh | 0.848 |
| automatic clustered-1000 | overlaps | 0 |
| hierarchical-keep-order dag-500 | time (ms) | 36.3 |
| hierarchical-keep-order dag-500 | meanMove (edges) | 0.224 |
| hierarchical-keep-order dag-500 | p95Move (edges) | 0.824 |
| hierarchical-keep-order dag-500 | maxMove (edges) | 7.74 |
| hierarchical-keep-order dag-500 | stress against fresh | 0.876 |
| hierarchical-keep-order dag-500 | crossings against fresh | 3.4 |
| hierarchical-keep-order dag-500 | overlaps | 0 |
| automatic scale-free-1000 | time (ms) | 123 |
| automatic scale-free-1000 | meanMove (edges) | 0.0512 |
| automatic scale-free-1000 | p95Move (edges) | 0.18 |
| automatic scale-free-1000 | maxMove (edges) | 2.47 |
| automatic scale-free-1000 | stress against fresh | 1.01 |
| automatic scale-free-1000 | crossings against fresh | 1.09 |
| automatic scale-free-1000 | overlaps | 0 |
| automatic real-hono-imports | time (ms) | 15.7 |
| automatic real-hono-imports | meanMove (edges) | 0.0533 |
| automatic real-hono-imports | p95Move (edges) | 0.147 |
| automatic real-hono-imports | maxMove (edges) | 2.4 |
| automatic real-hono-imports | stress against fresh | 1.06 |
| automatic real-hono-imports | crossings against fresh | 1.17 |
| automatic real-hono-imports | overlaps | 0 |
| automatic clustered-5000 | time (ms) | 125 |
| automatic clustered-5000 | meanMove (edges) | 0.143 |
| automatic clustered-5000 | p95Move (edges) | 0.637 |
| automatic clustered-5000 | maxMove (edges) | 8.33 |
| automatic clustered-5000 | stress against fresh | 3.19 |
| automatic clustered-5000 | crossings against fresh | 1.13 |
| automatic clustered-5000 | overlaps | 0 |
| incremental clustered-1000 | time (ms) | 137 |
| incremental clustered-1000 | meanMove (edges) | 0 |
| incremental clustered-1000 | p95Move (edges) | 0 |
| incremental clustered-1000 | maxMove (edges) | 0 |
| incremental clustered-1000 | stress against fresh | 3.19 |
| incremental clustered-1000 | crossings against fresh | 4.03 |
| incremental clustered-1000 | overlaps | 12 |
| hierarchical dag-500 | time (ms) | 92.5 |
| hierarchical dag-500 | meanMove (edges) | 5.23 |
| hierarchical dag-500 | p95Move (edges) | 14.7 |
| hierarchical dag-500 | maxMove (edges) | 43.8 |
| hierarchical dag-500 | stress against fresh | 1 |
| hierarchical dag-500 | crossings against fresh | 1 |
| hierarchical dag-500 | overlaps | 0 |
| hierarchical-keep-order real-hono-imports | time (ms) | 42.6 |
| hierarchical-keep-order real-hono-imports | meanMove (edges) | 0.145 |
| hierarchical-keep-order real-hono-imports | p95Move (edges) | 0.48 |
| hierarchical-keep-order real-hono-imports | maxMove (edges) | 6.28 |
| hierarchical-keep-order real-hono-imports | stress against fresh | 1.04 |
| hierarchical-keep-order real-hono-imports | crossings against fresh | 1.41 |
| hierarchical-keep-order real-hono-imports | overlaps | 0 |

## analysis

| Case | Metric | graphspotlight | graphology |
| --- | --- | ---: | ---: |
| components scale-free-1000 | time (ms) | 0.159 | 2.01 |
| components scale-free-10000 | time (ms) | 0.765 | 19.8 |
| components clustered-100000 | time (ms) | 11.2 | 234 |
| pagerank scale-free-1000 | time (ms) | 0.351 | 1.8 |
| pagerank scale-free-1000 | difference | 0.00128 |  |
| pagerank scale-free-10000 | time (ms) | 4.37 | 9.08 |
| pagerank scale-free-10000 | difference | 0.0993 |  |
| pagerank clustered-100000 | time (ms) | 126 | 197 |
| pagerank clustered-100000 | difference | 0.337 |  |
| betweenness scale-free-1000 | time (ms) | 85.3 | 104 |
| betweenness scale-free-1000 | difference | 1.67e-16 |  |
| communities scale-free-1000 | time (ms) | 11 | 2.51 |
| communities scale-free-1000 | modularity loss | 0.466 | 0.476 |
| communities scale-free-10000 | time (ms) | 27 | 28.3 |
| communities scale-free-10000 | modularity loss | 0.459 | 0.466 |
| communities clustered-100000 | time (ms) | 208 | 224 |
| communities clustered-100000 | modularity loss | 0.00749 | 0.00762 |
| shortest-path scale-free-1000 | time (ms) | 0.0285 | 0.0142 |
| shortest-path scale-free-10000 | time (ms) | 0.0659 | 0.053 |
| shortest-path clustered-100000 | time (ms) | 0.0849 | 0.0187 |

## browser

| Case | Metric | graphspotlight | graphspotlight-webgl | sigma | cytoscape | g6 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 100 | first image (ms) | 33.9 | 174 | 351 | 71.5 | 93 |
| 100 | heap (MB) | 1.56 | 1.6 | 1.87 | 3.17 | 6.77 |
| 100 | pan script (ms) | 0.59 | 0.313 | 0.628 | 0.604 | 1.99 |
| 100 | pan frame p95 (ms) | 16.8 | 16.7 | 16.7 | 16.7 | 16.8 |
| 100 | zoom script (ms) | 0.497 | 0.633 | 0.562 | 1.58 | 1.54 |
| 100 | zoom frame p95 (ms) | 16.7 | 33.3 | 16.8 | 16.8 | 16.8 |
| 100 | pan-near script (ms) | 0.488 | 0.305 | 0.499 | 0.234 | 1.7 |
| 100 | pan-near frame p95 (ms) | 16.8 | 16.7 | 16.8 | 16.7 | 16.8 |
| 100 | hover script (ms) | 6.44 | 0.518 | 0.802 | 2.3 | 1.83 |
| 100 | hover frame p95 (ms) | 16.7 | 16.8 | 16.7 | 16.8 | 16.7 |
| 100 | drag script (ms) | 0.735 | 0.535 | 0.79 | 2.31 | 1.8 |
| 100 | drag frame p95 (ms) | 16.7 | 16.7 | 16.7 | 16.7 | 16.8 |
| 100 | idle work (ms/s) | 0.236 | 0.161 |  |  |  |
| 1000 | first image (ms) | 52.8 | 220 | 450 | 276 | 422 |
| 1000 | heap (MB) | 3.2 | 2.6 | 4.37 | 13.5 | 33.6 |
| 1000 | pan script (ms) | 1.11 | 0.382 | 0.542 | 5.85 | 21 |
| 1000 | pan frame p95 (ms) | 16.7 | 66.7 | 66.7 | 33.4 | 50.1 |
| 1000 | zoom script (ms) | 1.14 | 0.698 | 0.514 | 3.82 | 22.5 |
| 1000 | zoom frame p95 (ms) | 16.7 | 117 | 66.7 | 50 | 66.7 |
| 1000 | pan-near script (ms) | 1.14 | 0.26 | 0.468 | 0.243 | 20 |
| 1000 | pan-near frame p95 (ms) | 16.8 | 100 | 66.8 | 16.8 | 50.1 |
| 1000 | hover script (ms) | 0.994 | 0.506 | 0.716 | 15.2 | 18.5 |
| 1000 | hover frame p95 (ms) | 16.7 | 66.8 | 66.7 | 33.4 | 33.4 |
| 1000 | drag script (ms) | 1.36 | 0.553 | 2.34 | 15.1 | 18.5 |
| 1000 | drag frame p95 (ms) | 16.8 | 66.8 | 66.7 | 33.4 | 33.4 |
| 1000 | idle work (ms/s) | 0.147 | 0.15 |  |  |  |
| 10000 | first image (ms) | 238 |  |  | 1,690 | 3,021 |
| 10000 | heap (MB) | 18.9 |  |  | 114 | 293 |
| 10000 | pan script (ms) | 6.76 |  |  | 48.5 | 296 |
| 10000 | pan frame p95 (ms) | 83.4 |  |  | 300 | 333 |
| 10000 | zoom script (ms) | 6.35 |  |  | 89.6 | 341 |
| 10000 | zoom frame p95 (ms) | 150 |  |  | 317 | 383 |
| 10000 | pan-near script (ms) | 5.08 |  |  | 135 | 304 |
| 10000 | pan-near frame p95 (ms) | 100 |  |  | 233 | 317 |
| 10000 | hover script (ms) | 4.33 |  |  | 263 | 286 |
| 10000 | hover frame p95 (ms) | 16.7 |  |  | 283 | 317 |
| 10000 | drag script (ms) | 6.3 |  |  | 271 | 286 |
| 10000 | drag frame p95 (ms) | 66.7 |  |  | 300 | 300 |
| 10000 | idle work (ms/s) | 0.155 |  |  |  |  |
| 100000 | first image (ms) |  | 6,898 |  |  |  |
| 100000 | heap (MB) |  | 108 |  |  |  |
| 100000 | pan script (ms) |  | 0.498 |  |  |  |
| 100000 | pan frame p95 (ms) |  | 4,600 |  |  |  |
| 100000 | zoom script (ms) |  | 3.29 |  |  |  |
| 100000 | zoom frame p95 (ms) |  | 10,316 |  |  |  |
| 100000 | pan-near script (ms) |  | 0.397 |  |  |  |
| 100000 | pan-near frame p95 (ms) |  | 2,083 |  |  |  |
| 100000 | hover script (ms) |  | 1.01 |  |  |  |
| 100000 | hover frame p95 (ms) |  | 16.7 |  |  |  |
| 100000 | drag script (ms) |  | 5.38 |  |  |  |
| 100000 | drag frame p95 (ms) |  | 49.9 |  |  |  |
| 100000 | idle work (ms/s) |  | 0.238 |  |  |  |

## browser-labels

| Case | Metric | graphspotlight | graphspotlight-webgl |
| --- | --- | ---: | ---: |
| 1000 | first image (ms) | 82.5 |  |
| 1000 | heap (MB) | 3.92 |  |
| 1000 | pan script (ms) | 2.28 |  |
| 1000 | pan frame p95 (ms) | 16.8 |  |
| 1000 | zoom script (ms) | 2.49 |  |
| 1000 | zoom frame p95 (ms) | 16.7 |  |
| 1000 | pan-near script (ms) | 2.5 |  |
| 1000 | pan-near frame p95 (ms) | 16.7 |  |
| 1000 | hover script (ms) | 2.22 |  |
| 1000 | hover frame p95 (ms) | 16.8 |  |
| 1000 | drag script (ms) | 2.32 |  |
| 1000 | drag frame p95 (ms) | 16.7 |  |
| 10000 | first image (ms) | 276 |  |
| 10000 | heap (MB) | 20.3 |  |
| 10000 | pan script (ms) | 7.48 |  |
| 10000 | pan frame p95 (ms) | 83.4 |  |
| 10000 | zoom script (ms) | 8.23 |  |
| 10000 | zoom frame p95 (ms) | 150 |  |
| 10000 | pan-near script (ms) | 6.95 |  |
| 10000 | pan-near frame p95 (ms) | 217 |  |
| 10000 | hover script (ms) | 6.82 |  |
| 10000 | hover frame p95 (ms) | 66.7 |  |
| 10000 | drag script (ms) | 8.76 |  |
| 10000 | drag frame p95 (ms) | 66.7 |  |
| 10000 in view | first image (ms) | 254 | 619 |
| 10000 in view | heap (MB) | 10.8 | 12.7 |
| 10000 in view | pan-little script (ms) | 68.5 | 8.69 |
| 10000 in view | pan-little frame p95 (ms) | 83.4 | 233 |
| 10000 in view | zoom-little script (ms) | 70.1 | 8.28 |
| 10000 in view | zoom-little frame p95 (ms) | 83.4 | 233 |

## labels

| Case | Metric | graphspotlight |
| --- | --- | ---: |
| 1000 | overlaps at 1 | 0 |
| 1000 | overlaps at 2 | 0 |
| 1000 | overlaps at 0.1 | 0 |
| 1000 | overlaps at 0.25 | 0 |
| 1000 | overlaps at 0.5 | 0 |
| 1000 | lost while zooming in | 0 |
| 10000 | overlaps at 1 | 0 |
| 10000 | overlaps at 2 | 0 |
| 10000 | overlaps at 0.1 | 0 |
| 10000 | overlaps at 0.25 | 0 |
| 10000 | overlaps at 0.5 | 0 |
| 10000 | lost while zooming in | 0 |

## input

| Case | Metric | graphspotlight | graphspotlight-webgl |
| --- | --- | ---: | ---: |
| 1000, all in view | mouse pan script p95 (ms) | 3.4 | 1.8 |
| 1000, all in view | mouse pan frame p95 (ms) | 29.5 | 14 |
| 1000, all in view | mouse zoom script p95 (ms) | 3.9 | 2.5 |
| 1000, all in view | mouse zoom frame p95 (ms) | 81.4 | 40 |
| 1000, all in view | mouse hover script p95 (ms) | 2.5 | 2.1 |
| 1000, all in view | mouse hover frame p95 (ms) | 21.4 | 20.6 |
| 1000, all in view | mouse select script p95 (ms) | 2.5 | 2.2 |
| 1000, all in view | mouse select frame p95 (ms) | 7.5 | 9.3 |
| 1000, all in view | mouse drag script p95 (ms) | 3.1 | 2.7 |
| 1000, all in view | mouse drag frame p95 (ms) | 29.9 | 13.8 |
| 1000, all in view | touch pan script p95 (ms) | 2.2 | 1.7 |
| 1000, all in view | touch pan frame p95 (ms) | 32.1 | 31.2 |
| 1000, all in view | touch zoom script p95 (ms) | 2.8 | 2.4 |
| 1000, all in view | touch zoom frame p95 (ms) | 64.8 | 31.3 |
| 1000, all in view | touch select script p95 (ms) | 3.2 | 2.9 |
| 1000, all in view | touch select frame p95 (ms) | 35.4 | 37.1 |
| 1000, all in view | touch drag script p95 (ms) | 2.8 | 2 |
| 1000, all in view | touch drag frame p95 (ms) | 47.5 | 31.3 |
| 1000, all in view | keyboard focus script p95 (ms) | 2.9 | 2.6 |
| 1000, all in view | keyboard focus frame p95 (ms) | 187 | 317 |
| 1000, all in view | keyboard select script p95 (ms) | 2.2 | 2.3 |
| 1000, all in view | keyboard select frame p95 (ms) | 10.6 | 186 |
| 1000, all in view | keyboard move script p95 (ms) | 3.4 | 2.6 |
| 1000, all in view | keyboard move frame p95 (ms) | 635 | 384 |
| 1000, near | mouse pan script p95 (ms) | 3.3 | 2.3 |
| 1000, near | mouse pan frame p95 (ms) | 31 | 13.5 |
| 1000, near | mouse zoom script p95 (ms) | 2.6 | 2.4 |
| 1000, near | mouse zoom frame p95 (ms) | 68.4 | 39.8 |
| 1000, near | mouse hover script p95 (ms) | 2.8 | 2.9 |
| 1000, near | mouse hover frame p95 (ms) | 20.8 | 24.5 |
| 1000, near | mouse select script p95 (ms) | 3 | 3.1 |
| 1000, near | mouse select frame p95 (ms) | 9.5 | 11.5 |
| 1000, near | mouse drag script p95 (ms) | 3.2 | 3.1 |
| 1000, near | mouse drag frame p95 (ms) | 30.7 | 14.3 |
| 1000, near | touch pan script p95 (ms) | 2.6 | 1.9 |
| 1000, near | touch pan frame p95 (ms) | 66.1 | 31.4 |
| 1000, near | touch zoom script p95 (ms) | 2.8 | 1.9 |
| 1000, near | touch zoom frame p95 (ms) | 70.3 | 31.7 |
| 1000, near | touch select script p95 (ms) | 3.8 | 2.5 |
| 1000, near | touch select frame p95 (ms) | 33.8 | 37.2 |
| 1000, near | touch drag script p95 (ms) | 3.7 | 2.3 |
| 1000, near | touch drag frame p95 (ms) | 67.1 | 31.6 |
| 1000, near | keyboard focus script p95 (ms) | 3.5 | 2.3 |
| 1000, near | keyboard focus frame p95 (ms) | 102 | 334 |
| 1000, near | keyboard select script p95 (ms) | 2.5 | 2.9 |
| 1000, near | keyboard select frame p95 (ms) | 134 | 218 |
| 1000, near | keyboard move script p95 (ms) | 3.6 | 2.9 |
| 1000, near | keyboard move frame p95 (ms) | 114 | 467 |
| 10000, all in view | mouse pan script p95 (ms) | 7.4 | 1.6 |
| 10000, all in view | mouse pan frame p95 (ms) | 80.9 | 14.5 |
| 10000, all in view | mouse zoom script p95 (ms) | 8.5 | 4 |
| 10000, all in view | mouse zoom frame p95 (ms) | 342 | 43.1 |
| 10000, all in view | mouse hover script p95 (ms) | 9.3 | 4.7 |
| 10000, all in view | mouse hover frame p95 (ms) | 131 | 23.4 |
| 10000, all in view | mouse select script p95 (ms) | 9.3 | 6.3 |
| 10000, all in view | mouse select frame p95 (ms) | 64.8 | 13.2 |
| 10000, all in view | mouse drag script p95 (ms) | 10.1 | 3.9 |
| 10000, all in view | mouse drag frame p95 (ms) | 80.5 | 14.3 |
| 10000, all in view | touch pan script p95 (ms) | 14.6 | 1.1 |
| 10000, all in view | touch pan frame p95 (ms) | 286 | 31.8 |
| 10000, all in view | touch zoom script p95 (ms) | 10 | 1.6 |
| 10000, all in view | touch zoom frame p95 (ms) | 308 | 31.4 |
| 10000, all in view | touch select script p95 (ms) | 10.8 | 5.3 |
| 10000, all in view | touch select frame p95 (ms) | 91.7 | 36.9 |
| 10000, all in view | touch drag script p95 (ms) | 9.5 | 3 |
| 10000, all in view | touch drag frame p95 (ms) | 156 | 31.1 |
| 10000, all in view | keyboard focus script p95 (ms) | 10.9 | 5.1 |
| 10000, all in view | keyboard focus frame p95 (ms) | 405 | 335 |
| 10000, all in view | keyboard select script p95 (ms) | 8.4 | 3.6 |
| 10000, all in view | keyboard select frame p95 (ms) | 64.3 | 251 |
| 10000, all in view | keyboard move script p95 (ms) | 16.2 | 6.2 |
| 10000, all in view | keyboard move frame p95 (ms) | 1,044 | 235 |
| 10000, near | mouse pan script p95 (ms) | 6.8 | 2.4 |
| 10000, near | mouse pan frame p95 (ms) | 101 | 14.2 |
| 10000, near | mouse zoom script p95 (ms) | 6.9 | 2.5 |
| 10000, near | mouse zoom frame p95 (ms) | 174 | 39.8 |
| 10000, near | mouse hover script p95 (ms) | 10.1 | 6.1 |
| 10000, near | mouse hover frame p95 (ms) | 38.4 | 23.4 |
| 10000, near | mouse select script p95 (ms) | 9.3 | 5.4 |
| 10000, near | mouse select frame p95 (ms) | 24.3 | 13 |
| 10000, near | mouse drag script p95 (ms) | 15.7 | 5.3 |
| 10000, near | mouse drag frame p95 (ms) | 231 | 26.9 |
| 10000, near | touch pan script p95 (ms) | 10.6 | 1.9 |
| 10000, near | touch pan frame p95 (ms) | 281 | 31.7 |
| 10000, near | touch zoom script p95 (ms) | 10.1 | 2.6 |
| 10000, near | touch zoom frame p95 (ms) | 340 | 31.9 |
| 10000, near | touch select script p95 (ms) | 11.9 | 6.4 |
| 10000, near | touch select frame p95 (ms) | 50.4 | 38.1 |
| 10000, near | touch drag script p95 (ms) | 18.7 | 5.1 |
| 10000, near | touch drag frame p95 (ms) | 389 | 31.6 |
| 10000, near | keyboard focus script p95 (ms) | 15.2 | 6.3 |
| 10000, near | keyboard focus frame p95 (ms) | 432 | 402 |
| 10000, near | keyboard select script p95 (ms) | 10.2 | 4.8 |
| 10000, near | keyboard select frame p95 (ms) | 68.4 | 236 |
| 10000, near | keyboard move script p95 (ms) | 21.5 | 5.6 |
| 10000, near | keyboard move frame p95 (ms) | 1,063 | 351 |

## navigation

| Case | Metric | graphspotlight |
| --- | --- | ---: |
| 100000 | open the graph, steps | 0 |
| 100000 | open the graph, unsolved | 0 |
| 100000 | open the graph, waiting (ms) | 961 |
| 100000 | find a service, steps | 3 |
| 100000 | find a service, unsolved | 0 |
| 100000 | find a service, waiting (ms) | 2,156 |
| 100000 | see its neighbors in another team, steps | 2 |
| 100000 | see its neighbors in another team, unsolved | 0 |
| 100000 | see its neighbors in another team, waiting (ms) | 635 |
| 100000 | go back to the overview, steps | 4 |
| 100000 | go back to the overview, unsolved | 0 |
| 100000 | go back to the overview, waiting (ms) | 1,255 |
| 100000 | find what failed in a team, steps | 5 |
| 100000 | find what failed in a team, unsolved | 0 |
| 100000 | find what failed in a team, waiting (ms) | 934 |
| 100000 | open it without own groups, steps | 0 |
| 100000 | open it without own groups, unsolved | 0 |
| 100000 | open it without own groups, waiting (ms) | 2,209 |

## leak

| Case | Metric | graphspotlight | graphspotlight-webgl |
| --- | --- | ---: | ---: |
| graphspotlight | per create and destroy (KB) | 3.34 |  |
| graphspotlight-webgl | per create and destroy (KB) |  | 0.989 |

## size

| Case | Metric | graphspotlight |
| --- | --- | ---: |
| download | Graph first download (KB) | 193 |
| download | SlimGraph first download (KB) | 180 |
| download | package adapter-csv (KB) | 8.3 |
| download | package adapter-diagram (KB) | 24.6 |
| download | package adapter-gexf (KB) | 16.2 |
| download | package adapter-graphml (KB) | 14.9 |
| download | package adapter-graphology (KB) | 9.16 |
| download | package adapter-maplibre (KB) | 46.7 |
| download | package adapter-neo4j (KB) | 4.91 |
| download | package analytics (KB) | 48.8 |
| download | package angular (KB) | 27.7 |
| download | package core (KB) | 30.2 |
| download | package editing (KB) | 43.3 |
| download | package engine (KB) | 279 |
| download | package export-browser (KB) | 199 |
| download | package interactions (KB) | 82.1 |
| download | package layer-density (KB) | 5.69 |
| download | package layer-minimap (KB) | 8.69 |
| download | package layout-elk (KB) | 9.9 |
| download | package layout-webgl (KB) | 6.13 |
| download | package layouts (KB) | 249 |
| download | package react (KB) | 37.1 |
| download | package renderer (KB) | 272 |
| download | package renderer-webgl (KB) | 36.2 |
| download | package spatial (KB) | 19.7 |
| download | package svelte (KB) | 0.945 |
| download | package vue (KB) | 23.5 |

## Not measured

- layout-force scale-free-100000 graphspotlight-stress: over 180 s
- layout-force scale-free-100000 graphspotlight-force-atlas: over 180 s
- browser 10000 graphspotlight-webgl: over 180 s
- browser 10000 sigma: over 180 s
- browser 100000 sigma: over 180 s
