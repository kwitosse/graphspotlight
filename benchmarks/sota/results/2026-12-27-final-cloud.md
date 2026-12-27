# Benchmark report

2026-12-27, commit 5914b024, Node.js v22.24.0, Intel(R) Xeon(R) Processor @ 2.30GHz, 4 cores, linux 6.18.44-fc-v5796 x64.

Lower is better everywhere. Times are medians. "script" is JavaScript time
per frame, which does not depend on the graphics card. "frame p95" does.

## Layout quality index

Against the best other library in each single metric. 1 means as good as
all of them at once.

| Family | Library | Index |
| --- | --- | ---: |
| layered | graphspotlight | 0.995 |
| layered | elk | 1.65 |
| layered | dagre | 2.64 |
| layered | graphviz | 0.679 |
| tree | graphspotlight | 0.957 |
| tree | elk | 1.13 |
| tree | dagre | 0.886 |
| force | graphspotlight | 0.614 |
| force | graphspotlight-stress | 0.644 |
| force | graphspotlight-force | 1.18 |
| force | graphspotlight-force-atlas | 0.631 |
| force | forceatlas2 | 2.15 |
| force | d3-force | 1.63 |
| force | graphviz | 1.07 |
| force | cytoscape | 2.74 |
| force | g6 | 2.5 |

## core

| Case | Metric | graphspotlight | graphology |
| --- | --- | ---: | ---: |
| 100 | load (ms) | 0.297 | 0.207 |
| 100 | heap (MB) | 0.0706 | 0.0737 |
| 100 | batch of 1,000 (ms) | 0.0288 | 0.00617 |
| 100 | read (µs) | 0.536 | 0.591 |
| 100 | neighbors (µs) | 2.66 | 1.55 |
| 100 | move (µs) | 2.07 | 0.63 |
| 100 | attribute (µs) | 2.18 | 0.383 |
| 100 | add-node (µs) | 1.42 | 0.45 |
| 100 | add-edge (µs) | 2.76 | 1.33 |
| 100 | remove-edge (µs) | 2.86 | 1.37 |
| 100 | remove-node (µs) | 8.95 | 3.02 |
| 1000 | load (ms) | 1.31 | 1.28 |
| 1000 | heap (MB) | 0.671 | 0.684 |
| 1000 | batch of 1,000 (ms) | 0.24 | 0.0585 |
| 1000 | read (µs) | 0.393 | 0.42 |
| 1000 | neighbors (µs) | 3.69 | 1.27 |
| 1000 | move (µs) | 2.88 | 0.477 |
| 1000 | attribute (µs) | 2.46 | 0.374 |
| 1000 | add-node (µs) | 1.42 | 0.364 |
| 1000 | add-edge (µs) | 3.72 | 0.96 |
| 1000 | remove-edge (µs) | 4.51 | 0.99 |
| 1000 | remove-node (µs) | 15.9 | 4.11 |
| 10000 | load (ms) | 14.9 | 36.1 |
| 10000 | heap (MB) | 7.22 | 9.5 |
| 10000 | batch of 1,000 (ms) | 0.634 | 0.286 |
| 10000 | read (µs) | 0.377 | 0.448 |
| 10000 | neighbors (µs) | 6.52 | 2.08 |
| 10000 | move (µs) | 1.74 | 0.524 |
| 10000 | attribute (µs) | 1.63 | 0.418 |
| 10000 | add-node (µs) | 1.77 | 0.584 |
| 10000 | add-edge (µs) | 3.39 | 1.72 |
| 10000 | remove-edge (µs) | 3.67 | 1.79 |
| 10000 | remove-node (µs) | 15.8 | 6.96 |
| 100000 | load (ms) | 218 | 613 |
| 100000 | heap (MB) | 69.4 | 97.3 |
| 100000 | batch of 1,000 (ms) | 1.12 | 0.302 |
| 100000 | read (µs) | 0.455 | 0.456 |
| 100000 | neighbors (µs) | 9.73 | 3.22 |
| 100000 | move (µs) | 2.55 | 0.54 |
| 100000 | attribute (µs) | 1.63 | 0.417 |
| 100000 | add-node (µs) | 2.43 | 0.81 |
| 100000 | add-edge (µs) | 4.42 | 2.06 |
| 100000 | remove-edge (µs) | 4.07 | 2.91 |
| 100000 | remove-node (µs) | 22.5 | 10.7 |
| 1000000 | load (ms) | 4,038 | 9,250 |
| 1000000 | heap (MB) | 672 | 957 |
| 1000000 | batch of 1,000 (ms) | 1.24 | 0.401 |
| 1000000 | read (µs) | 0.52 | 0.824 |
| 1000000 | neighbors (µs) | 13.6 | 4.76 |
| 1000000 | move (µs) | 3.36 | 0.655 |
| 1000000 | attribute (µs) | 1.65 | 0.473 |
| 1000000 | add-node (µs) | 2.38 | 1.11 |
| 1000000 | add-edge (µs) | 6.42 | 2.81 |
| 1000000 | remove-edge (µs) | 6.29 | 3.8 |
| 1000000 | remove-node (µs) | 35.6 | 14.7 |

## layout-layered

| Case | Metric | graphspotlight | elk | dagre | graphviz |
| --- | --- | ---: | ---: | ---: | ---: |
| dag-100 | time (ms) | 19.3 | 46.2 | 25.3 | 12.9 |
| dag-100 | longest block (ms) | 17.9 |  |  |  |
| dag-100 | not repeatable | 0 | 0 | 0 | 0 |
| dag-100 | crossings | 54 | 69 | 81 | 48 |
| dag-100 | overlaps | 0 | 0 | 0 | 0 |
| dag-100 | throughNodes | 0 | 5 | 13 | 0 |
| dag-100 | stress | 0.157 | 0.241 | 0.308 | 0.17 |
| dag-100 | edgeLengthVariation | 0.616 | 0.84 | 0.82 | 0.683 |
| dag-100 | bendsPerEdge | 0.093 | 0.132 | 0.922 | 0.116 |
| dag-100 | areaPerNode | 8.45 | 22.3 | 15.3 | 8.94 |
| dag-100 | angularLoss | 0.432 | 0.492 | 0.458 | 0.418 |
| dag-1000 | time (ms) | 167 | 600 | 4,467 | 237 |
| dag-1000 | longest block (ms) | 163 |  |  |  |
| dag-1000 | not repeatable | 0 | 0 | 0 | 0 |
| dag-1000 | crossings | 1,095 | 1,610 | 2,556 | 1,000 |
| dag-1000 | overlaps | 0 | 0 | 0 | 0 |
| dag-1000 | throughNodes | 0 | 129 | 821 | 0 |
| dag-1000 | stress | 0.0826 | 0.167 | 0.413 | 0.116 |
| dag-1000 | edgeLengthVariation | 0.721 | 1.07 | 1.47 | 0.845 |
| dag-1000 | bendsPerEdge | 0.243 | 0.145 | 0.937 | 0.215 |
| dag-1000 | areaPerNode | 7.59 | 89.4 | 38.3 | 7.61 |
| dag-1000 | angularLoss | 0.491 | 0.546 | 0.406 | 0.448 |
| tree-1000 | time (ms) | 30 | 167 | 166 | 119 |
| tree-1000 | longest block (ms) | 31.5 |  |  |  |
| tree-1000 | not repeatable | 0 | 0 | 0 | 0 |
| tree-1000 | crossings | 0 | 0 | 0 | 0 |
| tree-1000 | overlaps | 0 | 0 | 0 | 0 |
| tree-1000 | throughNodes | 0 | 0 | 21 | 0 |
| tree-1000 | stress | 0.323 | 0.333 | 0.323 | 0.324 |
| tree-1000 | edgeLengthVariation | 3.65 | 3.34 | 3.48 | 3.81 |
| tree-1000 | bendsPerEdge | 0.0601 | 0 | 0.896 | 0.019 |
| tree-1000 | areaPerNode | 20.7 | 112 | 20.7 | 20 |
| tree-1000 | angularLoss | 0.669 | 0.641 | 0.567 | 0.644 |
| scale-free-100 | time (ms) | 35.5 | 85.5 | 51.5 | 37.3 |
| scale-free-100 | longest block (ms) | 34.6 |  |  |  |
| scale-free-100 | not repeatable | 0 | 0 | 0 | 0 |
| scale-free-100 | crossings | 671 | 667 | 1,034 | 450 |
| scale-free-100 | overlaps | 0 | 0 | 0 | 0 |
| scale-free-100 | throughNodes | 0 | 25 | 72 | 0 |
| scale-free-100 | stress | 0.272 | 0.28 | 0.329 | 0.332 |
| scale-free-100 | edgeLengthVariation | 0.828 | 0.847 | 0.755 | 0.973 |
| scale-free-100 | bendsPerEdge | 0.659 | 0.762 | 1.35 | 1.12 |
| scale-free-100 | areaPerNode | 28.2 | 69.8 | 68.4 | 74.3 |
| scale-free-100 | angularLoss | 0.697 | 0.535 | 0.665 | 0.603 |
| components-1000 | time (ms) | 89.9 | 276 | 556 | 211 |
| components-1000 | longest block (ms) | 81.7 |  |  |  |
| components-1000 | not repeatable | 0 | 0 | 0 | 0 |
| components-1000 | crossings | 1,486 | 1,549 | 2,340 | 1,174 |
| components-1000 | overlaps | 0 | 0 | 0 | 0 |
| components-1000 | throughNodes | 0 | 72 | 435 | 0 |
| components-1000 | stress | 0.377 | 0.357 | 0.393 | 0.347 |
| components-1000 | edgeLengthVariation | 1.51 | 1.81 | 1.8 | 1.63 |
| components-1000 | bendsPerEdge | 0.286 | 0.235 | 0.91 | 0.327 |
| components-1000 | areaPerNode | 22.1 | 72.9 | 52.7 | 49.7 |
| components-1000 | angularLoss | 0.577 | 0.542 | 0.39 | 0.532 |
| real-hono-imports | time (ms) | 114 | 254 | 176 | 177 |
| real-hono-imports | longest block (ms) | 112 |  |  |  |
| real-hono-imports | not repeatable | 0 | 0 | 0 | 0 |
| real-hono-imports | crossings | 3,685 | 5,793 | 5,018 | 2,856 |
| real-hono-imports | overlaps | 0 | 0 | 0 | 0 |
| real-hono-imports | throughNodes | 0 | 44 | 140 | 1 |
| real-hono-imports | stress | 0.287 | 0.289 | 0.326 | 0.3 |
| real-hono-imports | edgeLengthVariation | 0.959 | 0.838 | 0.881 | 1.05 |
| real-hono-imports | bendsPerEdge | 0.967 | 1.04 | 1.49 | 1.55 |
| real-hono-imports | areaPerNode | 41.9 | 112 | 67.9 | 68.7 |
| real-hono-imports | angularLoss | 0.803 | 0.792 | 0.716 | 0.789 |
| real-adventureworks | time (ms) | 23.6 | 44.4 | 16.7 | 10.6 |
| real-adventureworks | longest block (ms) | 20.7 |  |  |  |
| real-adventureworks | not repeatable | 0 | 0 | 0 | 0 |
| real-adventureworks | crossings | 49 | 74 | 138 | 38 |
| real-adventureworks | overlaps | 0 | 0 | 0 | 0 |
| real-adventureworks | throughNodes | 0 | 5 | 36 | 0 |
| real-adventureworks | stress | 0.244 | 0.307 | 0.4 | 0.229 |
| real-adventureworks | edgeLengthVariation | 0.892 | 0.975 | 0.893 | 0.833 |
| real-adventureworks | bendsPerEdge | 0.267 | 0.384 | 1.12 | 0.337 |
| real-adventureworks | areaPerNode | 19.1 | 30.9 | 16.2 | 14.6 |
| real-adventureworks | angularLoss | 0.633 | 0.601 | 0.576 | 0.576 |
| real-cra-packages | time (ms) | 14.8 | 35.2 | 14.5 | 9.49 |
| real-cra-packages | longest block (ms) | 12.8 |  |  |  |
| real-cra-packages | not repeatable | 0 | 0 | 0 | 0 |
| real-cra-packages | crossings | 30 | 29 | 46 | 26 |
| real-cra-packages | overlaps | 0 | 0 | 0 | 0 |
| real-cra-packages | throughNodes | 0 | 4 | 12 | 0 |
| real-cra-packages | stress | 0.241 | 0.278 | 0.347 | 0.309 |
| real-cra-packages | edgeLengthVariation | 0.755 | 0.91 | 1.05 | 0.98 |
| real-cra-packages | bendsPerEdge | 0.31 | 0.226 | 0.976 | 0.31 |
| real-cra-packages | areaPerNode | 9.14 | 15.4 | 15.1 | 12.2 |
| real-cra-packages | angularLoss | 0.555 | 0.532 | 0.424 | 0.543 |

## layout-tree

| Case | Metric | graphspotlight | elk | dagre |
| --- | --- | ---: | ---: | ---: |
| tree-100 | time (ms) | 1.41 | 27.4 | 12.5 |
| tree-100 | longest block (ms) | 1.06 |  |  |
| tree-100 | not repeatable | 0 | 0 | 0 |
| tree-100 | crossings | 0 | 0 | 0 |
| tree-100 | overlaps | 0 | 0 | 0 |
| tree-100 | throughNodes | 0 | 8 | 1 |
| tree-100 | stress | 0.299 | 0.3 | 0.299 |
| tree-100 | edgeLengthVariation | 1.52 | 1.61 | 1.37 |
| tree-100 | bendsPerEdge | 0 | 0 | 0.869 |
| tree-100 | areaPerNode | 10.6 | 5.97 | 14.2 |
| tree-100 | angularLoss | 0.617 | 0.68 | 0.661 |
| tree-1000 | time (ms) | 9.45 | 192 | 165 |
| tree-1000 | longest block (ms) | 6.85 |  |  |
| tree-1000 | not repeatable | 0 | 0 | 0 |
| tree-1000 | crossings | 0 | 0 | 0 |
| tree-1000 | overlaps | 0 | 0 | 0 |
| tree-1000 | throughNodes | 0 | 164 | 21 |
| tree-1000 | stress | 0.323 | 0.322 | 0.323 |
| tree-1000 | edgeLengthVariation | 3.29 | 3.85 | 3.48 |
| tree-1000 | bendsPerEdge | 1.76 | 0 | 0.896 |
| tree-1000 | areaPerNode | 15.4 | 8.43 | 20.7 |
| tree-1000 | angularLoss | 0.858 | 0.67 | 0.567 |
| tree-10000 | time (ms) | 110 |  |  |
| tree-10000 | longest block (ms) | 102 |  |  |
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
| tree-100 | time (ms) | 18.8 | 10.4 | 46.2 | 14.4 | 14.2 | 66.3 | 35.6 | 185 | 65.3 |
| tree-100 | longest block (ms) | 18.8 | 10.2 | 46.6 | 12.1 |  |  |  |  |  |
| tree-100 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| tree-100 | crossings | 9 | 14 | 36 | 3 | 6 | 36 | 13 | 18 | 7 |
| tree-100 | overlaps | 0 | 0 | 0 | 0 | 42 | 0 | 18 | 26 | 64 |
| tree-100 | throughNodes | 13 | 24 | 34 | 2 | 15 | 30 | 27 | 31 | 60 |
| tree-100 | stress | 0.101 | 0.0965 | 0.162 | 0.125 | 0.144 | 0.191 | 0.0966 | 0.17 | 0.166 |
| tree-100 | edgeLengthVariation | 0.265 | 0.175 | 0.365 | 0.821 | 0.832 | 0.561 | 0.163 | 0.344 | 1.03 |
| tree-100 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| tree-100 | areaPerNode | 7.9 | 9.08 | 4.55 | 31.6 | 12.2 | 4.1 | 6.81 | 5.32 | 15.4 |
| tree-100 | angularLoss | 0.574 | 0.657 | 0.574 | 0.472 | 0.52 | 0.535 | 0.647 | 0.601 | 0.621 |
| tree-1000 | time (ms) | 213 | 50.6 | 856 | 79.5 | 821 | 1,204 | 2,386 | 18,680 | 4,675 |
| tree-1000 | longest block (ms) | 23.8 | 12.7 | 836 | 12.8 |  |  |  |  |  |
| tree-1000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| tree-1000 | crossings | 2,121 | 14,959 | 1,131 | 175 | 208 | 1,298 | 2,489 | 1,055 | 41 |
| tree-1000 | overlaps | 0 | 0 | 0 | 0 | 753 | 87 | 1,449 | 663 | 1,428 |
| tree-1000 | throughNodes | 1,116 | 1,907 | 1,120 | 234 | 945 | 1,002 | 4,212 | 1,577 | 2,345 |
| tree-1000 | stress | 0.39 | 0.197 | 0.171 | 0.153 | 0.187 | 0.193 | 0.124 | 0.208 | 0.172 |
| tree-1000 | edgeLengthVariation | 1.51 | 0.815 | 0.532 | 1.17 | 1.35 | 0.824 | 0.301 | 0.441 | 2.11 |
| tree-1000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| tree-1000 | areaPerNode | 51 | 97.4 | 4.2 | 24.7 | 8.78 | 3.77 | 1.86 | 2.72 | 43.6 |
| tree-1000 | angularLoss | 0.666 | 0.82 | 0.681 | 0.569 | 0.599 | 0.649 | 0.737 | 0.684 | 0.789 |
| dag-100 | time (ms) | 19.5 | 9.88 | 46.9 | 14.5 | 15.5 | 69.3 | 35.3 | 175 | 69.2 |
| dag-100 | longest block (ms) | 19.2 | 9.78 | 47 | 12.2 |  |  |  |  |  |
| dag-100 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| dag-100 | crossings | 53 | 53 | 118 | 39 | 50 | 170 | 58 | 68 | 61 |
| dag-100 | overlaps | 0 | 0 | 0 | 0 | 25 | 0 | 9 | 26 | 34 |
| dag-100 | throughNodes | 21 | 23 | 50 | 16 | 26 | 76 | 32 | 54 | 54 |
| dag-100 | stress | 0.0753 | 0.0724 | 0.167 | 0.0903 | 0.109 | 0.205 | 0.0733 | 0.156 | 0.135 |
| dag-100 | edgeLengthVariation | 0.254 | 0.211 | 0.326 | 0.496 | 0.523 | 0.436 | 0.203 | 0.292 | 0.551 |
| dag-100 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| dag-100 | areaPerNode | 19.3 | 24.8 | 4.28 | 21.8 | 9.99 | 4.17 | 12.4 | 7.03 | 14.3 |
| dag-100 | angularLoss | 0.454 | 0.462 | 0.518 | 0.407 | 0.414 | 0.54 | 0.393 | 0.506 | 0.423 |
| dag-1000 | time (ms) | 188 | 33.6 | 880 | 88.5 | 876 | 1,210 | 2,749 | 15,917 | 10,448 |
| dag-1000 | longest block (ms) | 25.3 | 12.8 | 874 | 12.9 |  |  |  |  |  |
| dag-1000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| dag-1000 | crossings | 1,016 | 1,100 | 3,372 | 593 | 2,103 | 8,886 | 1,050 | 2,623 | 1,341 |
| dag-1000 | overlaps | 0 | 0 | 0 | 0 | 961 | 152 | 299 | 691 | 1,017 |
| dag-1000 | throughNodes | 453 | 691 | 1,728 | 431 | 2,922 | 3,069 | 1,064 | 2,347 | 2,598 |
| dag-1000 | stress | 0.0389 | 0.0411 | 0.144 | 0.0596 | 0.182 | 0.281 | 0.0349 | 0.197 | 0.12 |
| dag-1000 | edgeLengthVariation | 0.294 | 0.502 | 0.412 | 0.55 | 0.685 | 0.57 | 0.239 | 0.325 | 0.711 |
| dag-1000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| dag-1000 | areaPerNode | 13.5 | 27.1 | 4.12 | 14.5 | 2.98 | 3.74 | 7.1 | 3.92 | 6.74 |
| dag-1000 | angularLoss | 0.442 | 0.488 | 0.552 | 0.394 | 0.441 | 0.525 | 0.447 | 0.526 | 0.467 |
| scale-free-100 | time (ms) | 19.9 | 11 | 47.9 | 15.5 | 15.2 | 66.6 | 54 | 203 | 70.9 |
| scale-free-100 | longest block (ms) | 19.5 | 11 | 48.5 | 12.2 |  |  |  |  |  |
| scale-free-100 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| scale-free-100 | crossings | 505 | 561 | 519 | 413 | 367 | 750 | 558 | 620 | 428 |
| scale-free-100 | overlaps | 0 | 0 | 0 | 0 | 15 | 13 | 4 | 31 | 17 |
| scale-free-100 | throughNodes | 115 | 116 | 168 | 129 | 116 | 230 | 108 | 244 | 145 |
| scale-free-100 | stress | 0.122 | 0.116 | 0.148 | 0.139 | 0.143 | 0.158 | 0.113 | 0.151 | 0.149 |
| scale-free-100 | edgeLengthVariation | 0.306 | 0.313 | 0.316 | 0.433 | 0.496 | 0.294 | 0.281 | 0.289 | 0.463 |
| scale-free-100 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| scale-free-100 | areaPerNode | 9.87 | 9.24 | 4.2 | 5.53 | 7.86 | 5.4 | 11 | 3.16 | 7.46 |
| scale-free-100 | angularLoss | 0.525 | 0.623 | 0.544 | 0.518 | 0.553 | 0.611 | 0.625 | 0.689 | 0.536 |
| scale-free-1000 | time (ms) | 188 | 39.9 | 836 | 109 | 954 | 1,126 | 5,258 | 20,201 | 13,148 |
| scale-free-1000 | longest block (ms) | 25.7 | 12.9 | 830 | 13 |  |  |  |  |  |
| scale-free-1000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| scale-free-1000 | crossings | 73,333 | 223,256 | 63,564 | 162,962 | 59,700 | 66,844 | 95,932 | 81,149 | 58,245 |
| scale-free-1000 | overlaps | 0 | 0 | 0 | 0 | 2,685 | 199 | 1,256 | 3,034 | 2,632 |
| scale-free-1000 | throughNodes | 5,803 | 10,900 | 8,101 | 11,350 | 17,994 | 9,498 | 16,829 | 25,091 | 18,101 |
| scale-free-1000 | stress | 0.185 | 0.197 | 0.19 | 0.213 | 0.183 | 0.19 | 0.155 | 0.179 | 0.185 |
| scale-free-1000 | edgeLengthVariation | 0.477 | 0.522 | 0.477 | 0.526 | 0.522 | 0.471 | 0.453 | 0.276 | 0.524 |
| scale-free-1000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| scale-free-1000 | areaPerNode | 13.7 | 9.47 | 4.32 | 6.29 | 1.04 | 3.74 | 1.93 | 0.97 | 1.09 |
| scale-free-1000 | angularLoss | 0.497 | 0.738 | 0.499 | 0.707 | 0.519 | 0.515 | 0.702 | 0.664 | 0.518 |
| grid-100 | time (ms) | 20 | 11.2 | 44 | 16.3 | 15.3 | 63 | 23.9 | 178 | 69.7 |
| grid-100 | longest block (ms) | 20 | 11.2 | 42.1 | 12.1 |  |  |  |  |  |
| grid-100 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| grid-100 | crossings | 0 | 0 | 113 | 0 | 0 | 212 | 0 | 100 | 0 |
| grid-100 | overlaps | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 0 |
| grid-100 | throughNodes | 0 | 0 | 31 | 0 | 0 | 95 | 0 | 29 | 0 |
| grid-100 | stress | 0.0177 | 0.0164 | 0.164 | 0.0263 | 0.0251 | 0.224 | 0.0164 | 0.12 | 0.0471 |
| grid-100 | edgeLengthVariation | 0.0767 | 0.0161 | 0.26 | 0.224 | 0.215 | 0.33 | 0.0134 | 0.218 | 0.34 |
| grid-100 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| grid-100 | areaPerNode | 31.4 | 21.9 | 5.58 | 10.9 | 34.5 | 6.22 | 36.9 | 7.62 | 33.8 |
| grid-100 | angularLoss | 0.148 | 0.108 | 0.64 | 0.205 | 0.188 | 0.661 | 0.106 | 0.468 | 0.24 |
| grid-1000 | time (ms) | 155 | 22.5 | 711 | 81.1 | 828 | 1,108 | 1,025 | 13,369 | 11,639 |
| grid-1000 | longest block (ms) | 23.4 | 12.9 | 711 | 12.9 |  |  |  |  |  |
| grid-1000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| grid-1000 | crossings | 0 | 0 | 3,752 | 0 | 2,240 | 9,151 | 0 | 2,522 | 901 |
| grid-1000 | overlaps | 0 | 0 | 0 | 0 | 69 | 64 | 0 | 115 | 146 |
| grid-1000 | throughNodes | 0 | 0 | 1,060 | 0 | 629 | 2,176 | 0 | 1,025 | 466 |
| grid-1000 | stress | 0.0137 | 0.0135 | 0.24 | 0.0198 | 0.21 | 0.334 | 0.0121 | 0.184 | 0.114 |
| grid-1000 | edgeLengthVariation | 0.068 | 0.103 | 0.372 | 0.16 | 0.526 | 0.436 | 0.0123 | 0.248 | 0.494 |
| grid-1000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| grid-1000 | areaPerNode | 39.5 | 25.8 | 5.83 | 10.4 | 12.5 | 8.45 | 69.8 | 5.02 | 27 |
| grid-1000 | angularLoss | 0.16 | 0.308 | 0.562 | 0.186 | 0.429 | 0.584 | 0.0485 | 0.544 | 0.311 |
| dense-100 | time (ms) | 21.7 | 12.1 | 52 | 18.1 | 19 | 67 | 87 | 235 | 106 |
| dense-100 | longest block (ms) | 20.5 | 12.3 | 52 | 12.3 |  |  |  |  |  |
| dense-100 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| dense-100 | crossings | 66,448 | 71,121 | 67,845 | 68,605 | 60,661 | 83,905 | 66,700 | 67,689 | 60,459 |
| dense-100 | overlaps | 0 | 0 | 0 | 0 | 57 | 6 | 57 | 275 | 52 |
| dense-100 | throughNodes | 1,711 | 1,790 | 2,270 | 2,088 | 2,934 | 3,619 | 2,807 | 6,409 | 2,936 |
| dense-100 | stress | 0.192 | 0.211 | 0.208 | 0.207 | 0.195 | 0.224 | 0.19 | 0.195 | 0.198 |
| dense-100 | edgeLengthVariation | 0.408 | 0.463 | 0.452 | 0.467 | 0.47 | 0.44 | 0.419 | 0.387 | 0.481 |
| dense-100 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| dense-100 | areaPerNode | 5.64 | 6.33 | 3.71 | 4.82 | 2.12 | 1.85 | 2.6 | 0.944 | 2.2 |
| dense-100 | angularLoss | 0.958 | 0.963 | 0.95 | 0.958 | 0.966 | 0.966 | 0.965 | 0.96 | 0.959 |
| dense-1000 | time (ms) | 216 | 48.4 | 937 | 124 | 920 | 1,296 | 4,522 | 20,141 | 15,078 |
| dense-1000 | longest block (ms) | 20.2 | 13.5 | 908 | 14.4 |  |  |  |  |  |
| dense-1000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| dense-1000 | crossings | 7,216,090 | 9,808,680 | 6,085,980 | 8,815,440 | 5,616,440 | 6,762,060 | 6,611,440 | 6,405,190 | 5,598,360 |
| dense-1000 | overlaps | 2 | 0 | 0 | 0 | 10,003 | 774 | 4,760 | 14,026 | 9,785 |
| dense-1000 | throughNodes | 81,704 | 76,898 | 92,192 | 90,242 | 367,526 | 124,644 | 246,166 | 494,948 | 363,992 |
| dense-1000 | stress | 0.223 | 0.242 | 0.22 | 0.241 | 0.211 | 0.216 | 0.207 | 0.213 | 0.212 |
| dense-1000 | edgeLengthVariation | 0.467 | 0.485 | 0.489 | 0.493 | 0.52 | 0.493 | 0.49 | 0.414 | 0.52 |
| dense-1000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| dense-1000 | areaPerNode | 7.08 | 8.76 | 3.35 | 5.9 | 0.288 | 1.76 | 0.567 | 0.235 | 0.314 |
| dense-1000 | angularLoss | 0.963 | 0.968 | 0.958 | 0.967 | 0.96 | 0.961 | 0.965 | 0.98 | 0.957 |
| clustered-100 | time (ms) | 21 | 11.7 | 45.3 | 16.4 | 16 | 61.9 | 38.5 | 195 | 71.7 |
| clustered-100 | longest block (ms) | 20.5 | 11.4 | 51.2 | 12.2 |  |  |  |  |  |
| clustered-100 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| clustered-100 | crossings | 123 | 141 | 197 | 95 | 107 | 192 | 140 | 157 | 113 |
| clustered-100 | overlaps | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 1 | 0 |
| clustered-100 | throughNodes | 28 | 38 | 56 | 44 | 29 | 75 | 25 | 38 | 38 |
| clustered-100 | stress | 0.0405 | 0.0345 | 0.196 | 0.0591 | 0.105 | 0.145 | 0.0343 | 0.119 | 0.195 |
| clustered-100 | edgeLengthVariation | 0.224 | 0.221 | 0.277 | 0.398 | 0.476 | 0.266 | 0.217 | 0.245 | 0.721 |
| clustered-100 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| clustered-100 | areaPerNode | 25.9 | 20 | 5.31 | 14.9 | 38.4 | 7.76 | 44.8 | 7.41 | 54.2 |
| clustered-100 | angularLoss | 0.621 | 0.63 | 0.657 | 0.611 | 0.631 | 0.661 | 0.628 | 0.636 | 0.645 |
| clustered-1000 | time (ms) | 184 | 30.2 | 804 | 86.3 | 873 | 1,115 | 1,913 | 18,361 | 11,509 |
| clustered-1000 | longest block (ms) | 25.4 | 12.9 | 799 | 12.9 |  |  |  |  |  |
| clustered-1000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| clustered-1000 | crossings | 3,139 | 4,130 | 5,094 | 1,668 | 2,353 | 6,748 | 3,329 | 4,194 | 1,726 |
| clustered-1000 | overlaps | 0 | 0 | 0 | 0 | 93 | 81 | 57 | 253 | 373 |
| clustered-1000 | throughNodes | 741 | 968 | 1,392 | 663 | 834 | 1,757 | 838 | 1,767 | 1,336 |
| clustered-1000 | stress | 0.0455 | 0.043 | 0.262 | 0.0497 | 0.279 | 0.305 | 0.0366 | 0.199 | 0.17 |
| clustered-1000 | edgeLengthVariation | 0.415 | 0.542 | 0.544 | 0.606 | 0.956 | 0.681 | 0.309 | 0.333 | 1.09 |
| clustered-1000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| clustered-1000 | areaPerNode | 22 | 21.4 | 5.47 | 14.5 | 18.2 | 8.23 | 26.2 | 4.36 | 48.6 |
| clustered-1000 | angularLoss | 0.674 | 0.712 | 0.681 | 0.623 | 0.645 | 0.685 | 0.694 | 0.698 | 0.678 |
| components-100 | time (ms) | 10.6 | 2.53 | 40.4 | 5.86 | 14.2 | 55.8 | 16.8 | 62.4 | 62.8 |
| components-100 | longest block (ms) | 10.3 | 2.24 | 39.9 | 5.43 |  |  |  |  |  |
| components-100 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| components-100 | crossings | 4 | 4 | 21 | 2 | 2 | 30 | 5 | 13 | 2 |
| components-100 | overlaps | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 | 0 |
| components-100 | throughNodes | 1 | 1 | 8 | 2 | 0 | 17 | 1 | 2 | 2 |
| components-100 | stress | 0.0417 | 0.0317 | 0.138 | 0.1 | 0.109 | 0.0783 | 0.0333 | 0.0652 | 0.167 |
| components-100 | edgeLengthVariation | 0.186 | 0.124 | 0.17 | 0.474 | 0.497 | 0.211 | 0.129 | 0.15 | 0.614 |
| components-100 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| components-100 | areaPerNode | 69.1 | 59.5 | 5.54 | 41.7 | 114 | 8.63 | 47.2 | 13.4 | 257 |
| components-100 | angularLoss | 0.313 | 0.327 | 0.522 | 0.315 | 0.31 | 0.457 | 0.335 | 0.406 | 0.369 |
| components-1000 | time (ms) | 263 | 142 | 710 | 199 | 787 | 997 | 776 | 4,116 | 8,322 |
| components-1000 | longest block (ms) | 21 | 13.3 | 709 | 14.1 |  |  |  |  |  |
| components-1000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| components-1000 | crossings | 676 | 806 | 1,056 | 505 | 629 | 1,169 | 840 | 987 | 487 |
| components-1000 | overlaps | 0 | 0 | 0 | 0 | 14 | 26 | 30 | 74 | 154 |
| components-1000 | throughNodes | 153 | 301 | 347 | 184 | 141 | 429 | 258 | 472 | 302 |
| components-1000 | stress | 0.115 | 0.0989 | 0.154 | 0.138 | 0.168 | 0.157 | 0.0989 | 0.137 | 0.168 |
| components-1000 | edgeLengthVariation | 0.533 | 0.249 | 0.439 | 0.931 | 1.03 | 0.523 | 0.228 | 0.295 | 1.19 |
| components-1000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| components-1000 | areaPerNode | 40.7 | 42.4 | 5.81 | 17.7 | 47.6 | 9.33 | 26.1 | 12.1 | 942 |
| components-1000 | angularLoss | 0.369 | 0.384 | 0.494 | 0.384 | 0.385 | 0.448 | 0.393 | 0.433 | 0.454 |
| clustered-10000 | time (ms) | 333 | 347 | 13,277 | 1,003 | 18,363 | 18,938 |  |  |  |
| clustered-10000 | longest block (ms) | 21 | 19.7 | 13,146 | 20.1 |  |  |  |  |  |
| clustered-10000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 |  |  |  |
| clustered-10000 | crossings | 27,642 | 78,881 | 180,026 | 24,383 | 150,162 | 319,937 |  |  |  |
| clustered-10000 | overlaps | 0 | 0 | 0 | 0 | 12,879 | 702 |  |  |  |
| clustered-10000 | throughNodes | 6,785 | 15,965 | 33,377 | 11,081 | 68,478 | 43,530 |  |  |  |
| clustered-10000 | stress | 0.0799 | 0.0187 | 0.636 | 0.261 | 0.683 | 0.706 |  |  |  |
| clustered-10000 | edgeLengthVariation | 0.654 | 1.05 | 0.913 | 0.855 | 1.22 | 1.04 |  |  |  |
| clustered-10000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 |  |  |  |
| clustered-10000 | areaPerNode | 79.1 | 89.6 | 5.86 | 11.6 | 3.15 | 9.01 |  |  |  |
| clustered-10000 | angularLoss | 0.692 | 0.749 | 0.701 | 0.702 | 0.711 | 0.708 |  |  |  |
| scale-free-10000 | time (ms) | 306 | 975 | 16,397 | 1,830 | 15,663 | 23,208 |  |  |  |
| scale-free-10000 | longest block (ms) | 21.9 | 81 | 17,950 | 52.8 |  |  |  |  |  |
| scale-free-10000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 |  |  |  |
| scale-free-10000 | crossings | 7,286,600 | 35,855,600 | 6,598,860 | 27,207,600 | 6,416,230 | 6,509,170 |  |  |  |
| scale-free-10000 | overlaps | 0 | 0 | 0 | 0 | 293,413 | 2,315 |  |  |  |
| scale-free-10000 | throughNodes | 205,868 | 450,290 | 296,530 | 460,185 | 2,163,010 | 328,744 |  |  |  |
| scale-free-10000 | stress | 0.198 | 0.212 | 0.188 | 0.228 | 0.183 | 0.18 |  |  |  |
| scale-free-10000 | edgeLengthVariation | 0.555 | 0.5 | 0.52 | 0.509 | 0.532 | 0.525 |  |  |  |
| scale-free-10000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 |  |  |  |
| scale-free-10000 | areaPerNode | 12.2 | 13.9 | 4.96 | 9.84 | 0.115 | 4.16 |  |  |  |
| scale-free-10000 | angularLoss | 0.51 | 0.759 | 0.493 | 0.743 | 0.521 | 0.496 |  |  |  |
| grid-10000 | time (ms) | 275 | 238 | 9,814 | 997 | 17,509 | 22,466 |  |  |  |
| grid-10000 | longest block (ms) | 20.9 | 20.5 | 9,589 | 20.3 |  |  |  |  |  |
| grid-10000 | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 |  |  |  |
| grid-10000 | crossings | 63 | 0 | 71,085 | 0 | 273,754 | 1,064,550 |  |  |  |
| grid-10000 | overlaps | 0 | 0 | 0 | 0 | 16,203 | 823 |  |  |  |
| grid-10000 | throughNodes | 63 | 0 | 17,947 | 0 | 111,268 | 86,621 |  |  |  |
| grid-10000 | stress | 0.018 | 0.0123 | 0.354 | 0.0222 | 0.485 | 0.513 |  |  |  |
| grid-10000 | edgeLengthVariation | 0.173 | 0.113 | 0.518 | 0.147 | 0.538 | 0.564 |  |  |  |
| grid-10000 | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 |  |  |  |
| grid-10000 | areaPerNode | 46.4 | 22.5 | 5.83 | 9.83 | 1.52 | 8.71 |  |  |  |
| grid-10000 | angularLoss | 0.249 | 0.278 | 0.45 | 0.188 | 0.576 | 0.658 |  |  |  |
| scale-free-100000 | time (ms) | 2,556 |  |  |  |  |  |  |  |  |
| scale-free-100000 | longest block (ms) | 34.7 |  |  |  |  |  |  |  |  |
| scale-free-100000 | not repeatable | 0 |  |  |  |  |  |  |  |  |
| scale-free-100000 | crossings | 741,042,000 |  |  |  |  |  |  |  |  |
| scale-free-100000 | overlaps | 492 |  |  |  |  |  |  |  |  |
| scale-free-100000 | throughNodes | 7,873,260 |  |  |  |  |  |  |  |  |
| scale-free-100000 | stress | 0.201 |  |  |  |  |  |  |  |  |
| scale-free-100000 | edgeLengthVariation | 0.608 |  |  |  |  |  |  |  |  |
| scale-free-100000 | bendsPerEdge | 0 |  |  |  |  |  |  |  |  |
| scale-free-100000 | areaPerNode | 8.6 |  |  |  |  |  |  |  |  |
| scale-free-100000 | angularLoss | 0.521 |  |  |  |  |  |  |  |  |
| clustered-100000 | time (ms) | 2,934 | 5,870 |  | 13,879 |  |  |  |  |  |
| clustered-100000 | longest block (ms) | 35.1 | 144 |  | 145 |  |  |  |  |  |
| clustered-100000 | not repeatable | 0 | 0 |  | 0 |  |  |  |  |  |
| clustered-100000 | crossings | 340,777 | 912,210 |  | 322,919 |  |  |  |  |  |
| clustered-100000 | overlaps | 0 | 0 |  | 0 |  |  |  |  |  |
| clustered-100000 | throughNodes | 83,826 | 168,114 |  | 155,114 |  |  |  |  |  |
| clustered-100000 | stress | 0.181 | 0.0099 |  | 0.602 |  |  |  |  |  |
| clustered-100000 | edgeLengthVariation | 0.784 | 1.34 |  | 0.956 |  |  |  |  |  |
| clustered-100000 | bendsPerEdge | 0 | 0 |  | 0 |  |  |  |  |  |
| clustered-100000 | areaPerNode | 559 | 1,919 |  | 16.5 |  |  |  |  |  |
| clustered-100000 | angularLoss | 0.709 | 0.76 |  | 0.725 |  |  |  |  |  |
| real-hono-imports | time (ms) | 46.2 | 29.6 | 95.9 | 35.7 | 36.9 | 133 | 139 | 414 | 647 |
| real-hono-imports | longest block (ms) | 21.2 | 12.5 | 95.7 | 12.9 |  |  |  |  |  |
| real-hono-imports | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| real-hono-imports | crossings | 2,264 | 2,207 | 2,866 | 1,815 | 1,761 | 3,468 | 2,740 | 2,802 | 1,683 |
| real-hono-imports | overlaps | 0 | 0 | 0 | 0 | 144 | 0 | 158 | 140 | 157 |
| real-hono-imports | throughNodes | 379 | 450 | 585 | 392 | 780 | 562 | 1,197 | 1,147 | 979 |
| real-hono-imports | stress | 0.113 | 0.0971 | 0.138 | 0.128 | 0.135 | 0.165 | 0.096 | 0.148 | 0.203 |
| real-hono-imports | edgeLengthVariation | 0.432 | 0.371 | 0.44 | 0.571 | 0.588 | 0.521 | 0.37 | 0.414 | 0.72 |
| real-hono-imports | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| real-hono-imports | areaPerNode | 5.9 | 8.42 | 4.43 | 10.8 | 4.58 | 4.06 | 3.06 | 2.63 | 6.11 |
| real-hono-imports | angularLoss | 0.781 | 0.8 | 0.797 | 0.748 | 0.762 | 0.79 | 0.846 | 0.841 | 0.755 |
| real-adventureworks | time (ms) | 11.2 | 5.32 | 29.2 | 7.69 | 7.71 | 42.8 | 21.4 | 89.9 | 33.1 |
| real-adventureworks | longest block (ms) | 10.7 | 5.13 | 29.2 | 7.38 |  |  |  |  |  |
| real-adventureworks | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| real-adventureworks | crossings | 27 | 25 | 45 | 14 | 16 | 93 | 25 | 33 | 19 |
| real-adventureworks | overlaps | 0 | 0 | 0 | 0 | 16 | 0 | 11 | 22 | 21 |
| real-adventureworks | throughNodes | 10 | 15 | 22 | 16 | 24 | 52 | 21 | 35 | 39 |
| real-adventureworks | stress | 0.0608 | 0.0553 | 0.119 | 0.0756 | 0.0878 | 0.222 | 0.0564 | 0.15 | 0.108 |
| real-adventureworks | edgeLengthVariation | 0.253 | 0.211 | 0.358 | 0.481 | 0.498 | 0.506 | 0.209 | 0.32 | 0.57 |
| real-adventureworks | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| real-adventureworks | areaPerNode | 11.2 | 12.3 | 4.99 | 21.5 | 10 | 4.06 | 8.22 | 5.51 | 14.3 |
| real-adventureworks | angularLoss | 0.395 | 0.413 | 0.539 | 0.418 | 0.375 | 0.504 | 0.457 | 0.523 | 0.403 |
| real-cra-packages | time (ms) | 10.4 | 4.75 | 28.4 | 6.94 | 6.72 | 39.5 | 16.3 | 81.9 | 31.3 |
| real-cra-packages | longest block (ms) | 9.75 | 4.74 | 27.7 | 6.9 |  |  |  |  |  |
| real-cra-packages | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| real-cra-packages | crossings | 21 | 39 | 63 | 22 | 17 | 77 | 32 | 40 | 26 |
| real-cra-packages | overlaps | 0 | 0 | 0 | 0 | 19 | 0 | 8 | 21 | 25 |
| real-cra-packages | throughNodes | 11 | 20 | 36 | 14 | 24 | 38 | 22 | 42 | 50 |
| real-cra-packages | stress | 0.0791 | 0.0692 | 0.148 | 0.107 | 0.114 | 0.202 | 0.0711 | 0.161 | 0.146 |
| real-cra-packages | edgeLengthVariation | 0.284 | 0.222 | 0.367 | 0.624 | 0.636 | 0.505 | 0.243 | 0.354 | 0.737 |
| real-cra-packages | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| real-cra-packages | areaPerNode | 9.35 | 10.6 | 4.37 | 20.1 | 8.61 | 4.1 | 9.58 | 5.71 | 11 |
| real-cra-packages | angularLoss | 0.492 | 0.506 | 0.599 | 0.505 | 0.48 | 0.585 | 0.512 | 0.641 | 0.515 |
| real-graphspotlight-files | time (ms) | 169 | 131 | 225 | 147 | 152 | 350 | 601 | 1,910 | 2,417 |
| real-graphspotlight-files | longest block (ms) | 21.1 | 12.7 | 218 | 12.8 |  |  |  |  |  |
| real-graphspotlight-files | not repeatable | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| real-graphspotlight-files | crossings | 22,265 | 60,291 | 21,291 | 15,908 | 15,371 | 17,423 | 27,962 | 26,588 | 13,497 |
| real-graphspotlight-files | overlaps | 0 | 0 | 0 | 0 | 212 | 43 | 494 | 477 | 273 |
| real-graphspotlight-files | throughNodes | 1,535 | 2,966 | 2,362 | 1,838 | 2,167 | 2,280 | 4,707 | 5,644 | 2,560 |
| real-graphspotlight-files | stress | 0.146 | 0.153 | 0.17 | 0.154 | 0.173 | 0.155 | 0.112 | 0.139 | 0.179 |
| real-graphspotlight-files | edgeLengthVariation | 0.555 | 0.525 | 0.588 | 0.631 | 0.836 | 0.612 | 0.439 | 0.493 | 0.863 |
| real-graphspotlight-files | bendsPerEdge | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| real-graphspotlight-files | areaPerNode | 15.8 | 9.4 | 4.5 | 8.22 | 10.3 | 6.79 | 3.03 | 2.12 | 7.41 |
| real-graphspotlight-files | angularLoss | 0.82 | 0.862 | 0.84 | 0.819 | 0.821 | 0.831 | 0.879 | 0.887 | 0.821 |

## routing

| Case | Metric | graphspotlight | graphspotlight-separate | elk |
| --- | --- | ---: | ---: | ---: |
| dag-100 | time (ms) | 7.93 | 8.85 |  |
| dag-100 | time again (ms) | 0.981 | 1.1 |  |
| dag-100 | time after a drag (ms) | 1.23 | 1.56 |  |
| dag-100 | without a way | 0 | 0 |  |
| dag-100 | sharedLength | 0 | 0 |  |
| dag-100 | joinedLength | 0.102 | 0 |  |
| dag-100 | crossings | 49 | 51 |  |
| dag-100 | overlaps | 0 | 0 |  |
| dag-100 | throughNodes | 0 | 0 |  |
| dag-100 | stress | 0.0753 | 0.0753 |  |
| dag-100 | edgeLengthVariation | 0.285 | 0.299 |  |
| dag-100 | bendsPerEdge | 1.47 | 0.977 |  |
| dag-100 | areaPerNode | 19.3 | 19.3 |  |
| dag-100 | angularLoss | 0.59 | 0.429 |  |
| dag-500 | time (ms) | 54.1 | 59 |  |
| dag-500 | time again (ms) | 5.22 | 5.34 |  |
| dag-500 | time after a drag (ms) | 4.77 | 4.25 |  |
| dag-500 | without a way | 0 | 0 |  |
| dag-500 | sharedLength | 0 | 0 |  |
| dag-500 | joinedLength | 0.0951 | 0 |  |
| dag-500 | crossings | 442 | 437 |  |
| dag-500 | overlaps | 0 | 0 |  |
| dag-500 | throughNodes | 0 | 0 |  |
| dag-500 | stress | 0.0446 | 0.0446 |  |
| dag-500 | edgeLengthVariation | 0.285 | 0.3 |  |
| dag-500 | bendsPerEdge | 1.56 | 1.11 |  |
| dag-500 | areaPerNode | 14.9 | 14.9 |  |
| dag-500 | angularLoss | 0.592 | 0.449 |  |
| clustered-1000 | time (ms) | 223 | 266 |  |
| clustered-1000 | time again (ms) | 14.6 | 15.8 |  |
| clustered-1000 | time after a drag (ms) | 11.2 | 12 |  |
| clustered-1000 | without a way | 0 | 0 |  |
| clustered-1000 | sharedLength | 0.000131 | 0 |  |
| clustered-1000 | joinedLength | 0.206 | 0 |  |
| clustered-1000 | crossings | 2,841 | 2,869 |  |
| clustered-1000 | overlaps | 0 | 0 |  |
| clustered-1000 | throughNodes | 0 | 0 |  |
| clustered-1000 | stress | 0.0455 | 0.0455 |  |
| clustered-1000 | edgeLengthVariation | 0.437 | 0.449 |  |
| clustered-1000 | bendsPerEdge | 1.6 | 1.35 |  |
| clustered-1000 | areaPerNode | 22 | 22 |  |
| clustered-1000 | angularLoss | 0.791 | 0.47 |  |
| clustered-10000 | time (ms) | 2,859 | 3,578 |  |
| clustered-10000 | time again (ms) | 220 | 246 |  |
| clustered-10000 | time after a drag (ms) | 130 | 155 |  |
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
| grid-1000 | time (ms) | 83.6 | 129 |  |
| grid-1000 | time again (ms) | 14.7 | 18 |  |
| grid-1000 | time after a drag (ms) | 7.58 | 7.99 |  |
| grid-1000 | without a way | 0 | 0 |  |
| grid-1000 | sharedLength | 0 | 0 |  |
| grid-1000 | joinedLength | 0.21 | 0 |  |
| grid-1000 | crossings | 2 | 2 |  |
| grid-1000 | overlaps | 0 | 0 |  |
| grid-1000 | throughNodes | 0 | 0 |  |
| grid-1000 | stress | 0.0137 | 0.0137 |  |
| grid-1000 | edgeLengthVariation | 0.0705 | 0.0695 |  |
| grid-1000 | bendsPerEdge | 1 | 1.04 |  |
| grid-1000 | areaPerNode | 39.5 | 39.5 |  |
| grid-1000 | angularLoss | 0.949 | 0.427 |  |
| real-hono-imports | time (ms) | 110 | 135 |  |
| real-hono-imports | time again (ms) | 3.76 | 3.82 |  |
| real-hono-imports | time after a drag (ms) | 10.2 | 13 |  |
| real-hono-imports | without a way | 0 | 0 |  |
| real-hono-imports | sharedLength | 0.0123 | 0.0111 |  |
| real-hono-imports | joinedLength | 0.831 | 0.00915 |  |
| real-hono-imports | crossings | 2,284 | 2,268 |  |
| real-hono-imports | overlaps | 0 | 0 |  |
| real-hono-imports | throughNodes | 0 | 0 |  |
| real-hono-imports | stress | 0.113 | 0.113 |  |
| real-hono-imports | edgeLengthVariation | 0.493 | 0.514 |  |
| real-hono-imports | bendsPerEdge | 2.94 | 2.44 |  |
| real-hono-imports | areaPerNode | 5.9 | 5.9 |  |
| real-hono-imports | angularLoss | 0.861 | 0.732 |  |
| real-adventureworks | time (ms) | 8.43 | 8.15 |  |
| real-adventureworks | time again (ms) | 0.927 | 0.786 |  |
| real-adventureworks | time after a drag (ms) | 3.64 | 4.82 |  |
| real-adventureworks | without a way | 0 | 0 |  |
| real-adventureworks | sharedLength | 0 | 0 |  |
| real-adventureworks | joinedLength | 0.222 | 0 |  |
| real-adventureworks | crossings | 23 | 24 |  |
| real-adventureworks | overlaps | 0 | 0 |  |
| real-adventureworks | throughNodes | 0 | 0 |  |
| real-adventureworks | stress | 0.0608 | 0.0608 |  |
| real-adventureworks | edgeLengthVariation | 0.299 | 0.31 |  |
| real-adventureworks | bendsPerEdge | 1.53 | 1.01 |  |
| real-adventureworks | areaPerNode | 11.2 | 11.2 |  |
| real-adventureworks | angularLoss | 0.541 | 0.382 |  |
| real-graphspotlight-files | time (ms) | 700 | 1,022 |  |
| real-graphspotlight-files | time again (ms) | 12 | 12.9 |  |
| real-graphspotlight-files | time after a drag (ms) | 15.2 | 18.2 |  |
| real-graphspotlight-files | without a way | 0 | 0 |  |
| real-graphspotlight-files | sharedLength | 0.0144 | 0.0194 |  |
| real-graphspotlight-files | joinedLength | 2.05 | 0.0143 |  |
| real-graphspotlight-files | crossings | 19,013 | 19,338 |  |
| real-graphspotlight-files | overlaps | 0 | 0 |  |
| real-graphspotlight-files | throughNodes | 0 | 0 |  |
| real-graphspotlight-files | stress | 0.146 | 0.146 |  |
| real-graphspotlight-files | edgeLengthVariation | 0.567 | 0.575 |  |
| real-graphspotlight-files | bendsPerEdge | 3.17 | 2.98 |  |
| real-graphspotlight-files | areaPerNode | 15.8 | 15.8 |  |
| real-graphspotlight-files | angularLoss | 0.897 | 0.787 |  |
| dag-100, nodes from ELK | time (ms) | 7.6 | 9.88 |  |
| dag-100, nodes from ELK | time again (ms) | 1.11 | 1.03 |  |
| dag-100, nodes from ELK | time after a drag (ms) | 1.25 | 1.99 |  |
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
| dag-500, nodes from ELK | time (ms) | 61.8 | 65.8 |  |
| dag-500, nodes from ELK | time again (ms) | 5.42 | 5.83 |  |
| dag-500, nodes from ELK | time after a drag (ms) | 4.14 | 4.76 |  |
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
| real-hono-imports, nodes from ELK | time (ms) | 85.3 | 106 |  |
| real-hono-imports, nodes from ELK | time again (ms) | 3.31 | 4.1 |  |
| real-hono-imports, nodes from ELK | time after a drag (ms) | 6.45 | 6.98 |  |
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
| automatic clustered-1000 | time (ms) | 38.5 |
| automatic clustered-1000 | meanMove (edges) | 0.0899 |
| automatic clustered-1000 | p95Move (edges) | 0.377 |
| automatic clustered-1000 | maxMove (edges) | 6.56 |
| automatic clustered-1000 | stress against fresh | 2.76 |
| automatic clustered-1000 | crossings against fresh | 0.712 |
| automatic clustered-1000 | overlaps | 0 |
| hierarchical-keep-order dag-500 | time (ms) | 32 |
| hierarchical-keep-order dag-500 | meanMove (edges) | 0.246 |
| hierarchical-keep-order dag-500 | p95Move (edges) | 0.867 |
| hierarchical-keep-order dag-500 | maxMove (edges) | 9.01 |
| hierarchical-keep-order dag-500 | stress against fresh | 1.03 |
| hierarchical-keep-order dag-500 | crossings against fresh | 1.9 |
| hierarchical-keep-order dag-500 | overlaps | 0 |
| automatic scale-free-1000 | time (ms) | 125 |
| automatic scale-free-1000 | meanMove (edges) | 0.0535 |
| automatic scale-free-1000 | p95Move (edges) | 0.187 |
| automatic scale-free-1000 | maxMove (edges) | 1.81 |
| automatic scale-free-1000 | stress against fresh | 0.947 |
| automatic scale-free-1000 | crossings against fresh | 0.803 |
| automatic scale-free-1000 | overlaps | 0 |
| automatic real-hono-imports | time (ms) | 15.7 |
| automatic real-hono-imports | meanMove (edges) | 0.0706 |
| automatic real-hono-imports | p95Move (edges) | 0.228 |
| automatic real-hono-imports | maxMove (edges) | 2.17 |
| automatic real-hono-imports | stress against fresh | 1.08 |
| automatic real-hono-imports | crossings against fresh | 1.2 |
| automatic real-hono-imports | overlaps | 0 |
| automatic clustered-5000 | time (ms) | 139 |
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
| incremental clustered-1000 | stress against fresh | 6.14 |
| incremental clustered-1000 | crossings against fresh | 6.32 |
| incremental clustered-1000 | overlaps | 30 |
| hierarchical dag-500 | time (ms) | 50.9 |
| hierarchical dag-500 | meanMove (edges) | 5.31 |
| hierarchical dag-500 | p95Move (edges) | 14.6 |
| hierarchical dag-500 | maxMove (edges) | 35.8 |
| hierarchical dag-500 | stress against fresh | 1 |
| hierarchical dag-500 | crossings against fresh | 1 |
| hierarchical dag-500 | overlaps | 0 |
| hierarchical-keep-order real-hono-imports | time (ms) | 35.6 |
| hierarchical-keep-order real-hono-imports | meanMove (edges) | 0.167 |
| hierarchical-keep-order real-hono-imports | p95Move (edges) | 0.542 |
| hierarchical-keep-order real-hono-imports | maxMove (edges) | 4.04 |
| hierarchical-keep-order real-hono-imports | stress against fresh | 1 |
| hierarchical-keep-order real-hono-imports | crossings against fresh | 1.45 |
| hierarchical-keep-order real-hono-imports | overlaps | 0 |

## analysis

| Case | Metric | graphspotlight | graphology |
| --- | --- | ---: | ---: |
| components scale-free-1000 | time (ms) | 0.159 | 2.02 |
| components scale-free-10000 | time (ms) | 0.711 | 16 |
| components clustered-100000 | time (ms) | 9.9 | 257 |
| pagerank scale-free-1000 | time (ms) | 0.329 | 1.62 |
| pagerank scale-free-1000 | difference | 0.00128 |  |
| pagerank scale-free-10000 | time (ms) | 4.31 | 8.5 |
| pagerank scale-free-10000 | difference | 0.0993 |  |
| pagerank clustered-100000 | time (ms) | 121 | 184 |
| pagerank clustered-100000 | difference | 0.337 |  |
| betweenness scale-free-1000 | time (ms) | 84.6 | 101 |
| betweenness scale-free-1000 | difference | 1.67e-16 |  |
| communities scale-free-1000 | time (ms) | 21.5 | 3.29 |
| communities scale-free-1000 | modularity loss | 0.466 | 0.477 |
| communities scale-free-10000 | time (ms) | 95.7 | 28.9 |
| communities scale-free-10000 | modularity loss | 0.458 | 0.468 |
| communities clustered-100000 | time (ms) | 377 | 218 |
| communities clustered-100000 | modularity loss | 0.00749 | 0.0076 |
| shortest-path scale-free-1000 | time (ms) | 0.0295 | 0.0147 |
| shortest-path scale-free-10000 | time (ms) | 0.0766 | 0.0493 |
| shortest-path clustered-100000 | time (ms) | 0.0837 | 0.0161 |

## browser

| Case | Metric | graphspotlight | graphspotlight-webgl | sigma | cytoscape | g6 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 100 | first image (ms) | 33.5 | 158 | 314 | 63.6 | 77.8 |
| 100 | heap (MB) | 1.56 | 1.6 | 1.87 | 3.18 | 6.78 |
| 100 | pan script (ms) | 0.507 | 0.233 | 0.385 | 0.44 | 1.48 |
| 100 | pan frame p95 (ms) | 16.8 | 16.8 | 16.7 | 16.8 | 16.7 |
| 100 | zoom script (ms) | 0.477 | 0.415 | 0.349 | 1.14 | 1.34 |
| 100 | zoom frame p95 (ms) | 16.7 | 16.7 | 16.7 | 16.7 | 16.7 |
| 100 | pan-near script (ms) | 0.457 | 0.207 | 0.296 | 0.145 | 1.29 |
| 100 | pan-near frame p95 (ms) | 16.7 | 16.7 | 16.7 | 16.7 | 16.7 |
| 100 | hover script (ms) | 5.37 | 0.41 | 0.438 | 1.61 | 1.39 |
| 100 | hover frame p95 (ms) | 16.8 | 16.7 | 16.8 | 16.7 | 16.7 |
| 100 | drag script (ms) | 0.581 | 0.441 | 0.506 | 1.62 | 1.26 |
| 100 | drag frame p95 (ms) | 16.7 | 16.7 | 16.7 | 16.8 | 16.7 |
| 100 | idle work (ms/s) | 0.146 | 0.143 |  |  |  |
| 1000 | first image (ms) | 50.7 | 181 | 404 | 256 | 374 |
| 1000 | heap (MB) | 3.2 | 2.6 | 4.37 | 13.5 | 33.6 |
| 1000 | pan script (ms) | 0.92 | 0.257 | 0.447 | 4.58 | 16.9 |
| 1000 | pan frame p95 (ms) | 16.8 | 66.7 | 66.7 | 33.4 | 33.4 |
| 1000 | zoom script (ms) | 0.949 | 0.569 | 0.45 | 3.45 | 18.2 |
| 1000 | zoom frame p95 (ms) | 16.7 | 100 | 66.8 | 50 | 50.1 |
| 1000 | pan-near script (ms) | 0.967 | 0.24 | 0.391 | 0.186 | 17.3 |
| 1000 | pan-near frame p95 (ms) | 16.8 | 83.4 | 66.7 | 16.8 | 50.1 |
| 1000 | hover script (ms) | 0.765 | 0.431 | 0.607 | 14.1 | 16.6 |
| 1000 | hover frame p95 (ms) | 16.7 | 66.7 | 66.7 | 33.4 | 33.4 |
| 1000 | drag script (ms) | 1.14 | 0.506 | 1.83 | 13.6 | 16.9 |
| 1000 | drag frame p95 (ms) | 16.8 | 66.7 | 66.7 | 33.4 | 33.4 |
| 1000 | idle work (ms/s) | 0.108 | 0.119 |  |  |  |
| 10000 | first image (ms) | 226 | 678 |  | 1,630 | 2,958 |
| 10000 | heap (MB) | 18.9 | 11.9 |  | 114 | 293 |
| 10000 | pan script (ms) | 6.62 | 0.291 |  | 51.3 | 272 |
| 10000 | pan frame p95 (ms) | 83.4 | 467 |  | 283 | 283 |
| 10000 | zoom script (ms) | 6.06 | 0.749 |  | 85.9 | 313 |
| 10000 | zoom frame p95 (ms) | 150 | 750 |  | 300 | 350 |
| 10000 | pan-near script (ms) | 4.79 | 0.255 |  | 131 | 283 |
| 10000 | pan-near frame p95 (ms) | 100 | 483 |  | 250 | 300 |
| 10000 | hover script (ms) | 3.75 | 0.449 |  | 250 | 282 |
| 10000 | hover frame p95 (ms) | 16.7 | 483 |  | 267 | 317 |
| 10000 | drag script (ms) | 6.03 | 0.802 |  | 248 | 278 |
| 10000 | drag frame p95 (ms) | 66.7 | 483 |  | 250 | 300 |
| 10000 | idle work (ms/s) | 0.119 | 0.125 |  |  |  |
| 100000 | first image (ms) |  | 5,765 |  |  |  |
| 100000 | heap (MB) |  | 108 |  |  |  |
| 100000 | pan script (ms) |  | 0.454 |  |  |  |
| 100000 | pan frame p95 (ms) |  | 4,516 |  |  |  |
| 100000 | zoom script (ms) |  | 3.59 |  |  |  |
| 100000 | zoom frame p95 (ms) |  | 7,733 |  |  |  |
| 100000 | pan-near script (ms) |  | 0.337 |  |  |  |
| 100000 | pan-near frame p95 (ms) |  | 1,450 |  |  |  |
| 100000 | hover script (ms) |  | 0.524 |  |  |  |
| 100000 | hover frame p95 (ms) |  | 16.7 |  |  |  |
| 100000 | drag script (ms) |  | 2.3 |  |  |  |
| 100000 | drag frame p95 (ms) |  | 33.4 |  |  |  |
| 100000 | idle work (ms/s) |  | 0.223 |  |  |  |

## browser-labels

| Case | Metric | graphspotlight | graphspotlight-webgl |
| --- | --- | ---: | ---: |
| 1000 | first image (ms) | 75 |  |
| 1000 | heap (MB) | 3.92 |  |
| 1000 | pan script (ms) | 1.83 |  |
| 1000 | pan frame p95 (ms) | 16.8 |  |
| 1000 | zoom script (ms) | 1.62 |  |
| 1000 | zoom frame p95 (ms) | 16.7 |  |
| 1000 | pan-near script (ms) | 1.52 |  |
| 1000 | pan-near frame p95 (ms) | 16.7 |  |
| 1000 | hover script (ms) | 1.71 |  |
| 1000 | hover frame p95 (ms) | 16.8 |  |
| 1000 | drag script (ms) | 1.84 |  |
| 1000 | drag frame p95 (ms) | 16.8 |  |
| 10000 | first image (ms) | 244 |  |
| 10000 | heap (MB) | 20.3 |  |
| 10000 | pan script (ms) | 6.81 |  |
| 10000 | pan frame p95 (ms) | 83.4 |  |
| 10000 | zoom script (ms) | 7.76 |  |
| 10000 | zoom frame p95 (ms) | 150 |  |
| 10000 | pan-near script (ms) | 5.86 |  |
| 10000 | pan-near frame p95 (ms) | 100 |  |
| 10000 | hover script (ms) | 6.48 |  |
| 10000 | hover frame p95 (ms) | 66.6 |  |
| 10000 | drag script (ms) | 7.88 |  |
| 10000 | drag frame p95 (ms) | 66.7 |  |
| 10000 in view | first image (ms) | 240 | 580 |
| 10000 in view | heap (MB) | 10.8 | 12.9 |
| 10000 in view | pan-little script (ms) | 63.6 | 7.89 |
| 10000 in view | pan-little frame p95 (ms) | 83.4 | 217 |
| 10000 in view | zoom-little script (ms) | 60.7 | 7.81 |
| 10000 in view | zoom-little frame p95 (ms) | 83.3 | 217 |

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
| 1000, all in view | mouse pan script p95 (ms) | 2.2 | 1.5 |
| 1000, all in view | mouse pan frame p95 (ms) | 14.6 | 14.5 |
| 1000, all in view | mouse zoom script p95 (ms) | 3.1 | 2 |
| 1000, all in view | mouse zoom frame p95 (ms) | 69.2 | 39.2 |
| 1000, all in view | mouse hover script p95 (ms) | 2.1 | 1.8 |
| 1000, all in view | mouse hover frame p95 (ms) | 21.1 | 20.2 |
| 1000, all in view | mouse select script p95 (ms) | 2.5 | 2.2 |
| 1000, all in view | mouse select frame p95 (ms) | 7.2 | 9.8 |
| 1000, all in view | mouse drag script p95 (ms) | 2.3 | 2.1 |
| 1000, all in view | mouse drag frame p95 (ms) | 29.9 | 15 |
| 1000, all in view | touch pan script p95 (ms) | 2 | 1.4 |
| 1000, all in view | touch pan frame p95 (ms) | 31.7 | 32 |
| 1000, all in view | touch zoom script p95 (ms) | 2.4 | 1.9 |
| 1000, all in view | touch zoom frame p95 (ms) | 65.4 | 32 |
| 1000, all in view | touch select script p95 (ms) | 2.3 | 2.5 |
| 1000, all in view | touch select frame p95 (ms) | 32.8 | 35.5 |
| 1000, all in view | touch drag script p95 (ms) | 2.5 | 1.8 |
| 1000, all in view | touch drag frame p95 (ms) | 43.4 | 32 |
| 1000, all in view | keyboard focus script p95 (ms) | 2.7 | 1.9 |
| 1000, all in view | keyboard focus frame p95 (ms) | 134 | 185 |
| 1000, all in view | keyboard select script p95 (ms) | 1.9 | 1.7 |
| 1000, all in view | keyboard select frame p95 (ms) | 12.8 | 201 |
| 1000, all in view | keyboard move script p95 (ms) | 2.6 | 1.6 |
| 1000, all in view | keyboard move frame p95 (ms) | 567 | 167 |
| 1000, near | mouse pan script p95 (ms) | 2.7 | 1.7 |
| 1000, near | mouse pan frame p95 (ms) | 31.4 | 14.8 |
| 1000, near | mouse zoom script p95 (ms) | 2.8 | 1.9 |
| 1000, near | mouse zoom frame p95 (ms) | 67.5 | 38 |
| 1000, near | mouse hover script p95 (ms) | 2.7 | 1.9 |
| 1000, near | mouse hover frame p95 (ms) | 20.7 | 20.3 |
| 1000, near | mouse select script p95 (ms) | 2.4 | 2.3 |
| 1000, near | mouse select frame p95 (ms) | 7.4 | 10 |
| 1000, near | mouse drag script p95 (ms) | 2.7 | 1.9 |
| 1000, near | mouse drag frame p95 (ms) | 31.1 | 14.9 |
| 1000, near | touch pan script p95 (ms) | 2.1 | 1.4 |
| 1000, near | touch pan frame p95 (ms) | 65.6 | 32.2 |
| 1000, near | touch zoom script p95 (ms) | 2.3 | 1.7 |
| 1000, near | touch zoom frame p95 (ms) | 65.7 | 31.9 |
| 1000, near | touch select script p95 (ms) | 3.6 | 2.2 |
| 1000, near | touch select frame p95 (ms) | 35.2 | 36.6 |
| 1000, near | touch drag script p95 (ms) | 3.2 | 1.5 |
| 1000, near | touch drag frame p95 (ms) | 65.7 | 32.1 |
| 1000, near | keyboard focus script p95 (ms) | 2.5 | 1.7 |
| 1000, near | keyboard focus frame p95 (ms) | 161 | 101 |
| 1000, near | keyboard select script p95 (ms) | 1.8 | 1.7 |
| 1000, near | keyboard select frame p95 (ms) | 10.2 | 184 |
| 1000, near | keyboard move script p95 (ms) | 2.9 | 1.7 |
| 1000, near | keyboard move frame p95 (ms) | 385 | 201 |
| 10000, all in view | mouse pan script p95 (ms) | 6.5 | 1 |
| 10000, all in view | mouse pan frame p95 (ms) | 82.6 | 14.6 |
| 10000, all in view | mouse zoom script p95 (ms) | 7.6 | 2.9 |
| 10000, all in view | mouse zoom frame p95 (ms) | 316 | 40.4 |
| 10000, all in view | mouse hover script p95 (ms) | 8 | 3.5 |
| 10000, all in view | mouse hover frame p95 (ms) | 121 | 20.2 |
| 10000, all in view | mouse select script p95 (ms) | 8.1 | 4.6 |
| 10000, all in view | mouse select frame p95 (ms) | 60.3 | 10.4 |
| 10000, all in view | mouse drag script p95 (ms) | 8.1 | 2.7 |
| 10000, all in view | mouse drag frame p95 (ms) | 67.9 | 14.7 |
| 10000, all in view | touch pan script p95 (ms) | 6.9 | 0.7 |
| 10000, all in view | touch pan frame p95 (ms) | 168 | 32 |
| 10000, all in view | touch zoom script p95 (ms) | 7.6 | 1.3 |
| 10000, all in view | touch zoom frame p95 (ms) | 296 | 32.2 |
| 10000, all in view | touch select script p95 (ms) | 8.9 | 4.3 |
| 10000, all in view | touch select frame p95 (ms) | 69.2 | 35.5 |
| 10000, all in view | touch drag script p95 (ms) | 8.4 | 2.6 |
| 10000, all in view | touch drag frame p95 (ms) | 142 | 32.2 |
| 10000, all in view | keyboard focus script p95 (ms) | 10.1 | 3.6 |
| 10000, all in view | keyboard focus frame p95 (ms) | 341 | 15.2 |
| 10000, all in view | keyboard select script p95 (ms) | 7 | 2.6 |
| 10000, all in view | keyboard select frame p95 (ms) | 66.3 | 16.6 |
| 10000, all in view | keyboard move script p95 (ms) | 13.1 | 4.8 |
| 10000, all in view | keyboard move frame p95 (ms) | 4,327 | 216 |
| 10000, near | mouse pan script p95 (ms) | 5.6 | 1.6 |
| 10000, near | mouse pan frame p95 (ms) | 100 | 14.9 |
| 10000, near | mouse zoom script p95 (ms) | 5.8 | 1.9 |
| 10000, near | mouse zoom frame p95 (ms) | 168 | 37.1 |
| 10000, near | mouse hover script p95 (ms) | 6.6 | 4.4 |
| 10000, near | mouse hover frame p95 (ms) | 31.9 | 21.4 |
| 10000, near | mouse select script p95 (ms) | 8.1 | 5.7 |
| 10000, near | mouse select frame p95 (ms) | 19.7 | 12.4 |
| 10000, near | mouse drag script p95 (ms) | 10.2 | 3.8 |
| 10000, near | mouse drag frame p95 (ms) | 133 | 14.9 |
| 10000, near | touch pan script p95 (ms) | 5.7 | 1.5 |
| 10000, near | touch pan frame p95 (ms) | 201 | 32.3 |
| 10000, near | touch zoom script p95 (ms) | 8.1 | 1.9 |
| 10000, near | touch zoom frame p95 (ms) | 322 | 31.9 |
| 10000, near | touch select script p95 (ms) | 8.5 | 5.7 |
| 10000, near | touch select frame p95 (ms) | 42.6 | 37.3 |
| 10000, near | touch drag script p95 (ms) | 10.8 | 3.9 |
| 10000, near | touch drag frame p95 (ms) | 272 | 32.2 |
| 10000, near | keyboard focus script p95 (ms) | 9 | 5.3 |
| 10000, near | keyboard focus frame p95 (ms) | 325 | 71 |
| 10000, near | keyboard select script p95 (ms) | 5.6 | 3.1 |
| 10000, near | keyboard select frame p95 (ms) | 332 | 13.5 |
| 10000, near | keyboard move script p95 (ms) | 11 | 4 |
| 10000, near | keyboard move frame p95 (ms) | 511 | 235 |

## navigation

| Case | Metric | graphspotlight |
| --- | --- | ---: |
| 100000 | open the graph, steps | 0 |
| 100000 | open the graph, unsolved | 0 |
| 100000 | open the graph, waiting (ms) | 808 |
| 100000 | find a service, steps | 3 |
| 100000 | find a service, unsolved | 0 |
| 100000 | find a service, waiting (ms) | 1,854 |
| 100000 | see its neighbors in another team, steps | 2 |
| 100000 | see its neighbors in another team, unsolved | 0 |
| 100000 | see its neighbors in another team, waiting (ms) | 591 |
| 100000 | go back to the overview, steps | 4 |
| 100000 | go back to the overview, unsolved | 0 |
| 100000 | go back to the overview, waiting (ms) | 984 |
| 100000 | find what failed in a team, steps | 5 |
| 100000 | find what failed in a team, unsolved | 0 |
| 100000 | find what failed in a team, waiting (ms) | 787 |
| 100000 | open it without own groups, steps | 0 |
| 100000 | open it without own groups, unsolved | 0 |
| 100000 | open it without own groups, waiting (ms) | 1,947 |

## leak

| Case | Metric | graphspotlight | graphspotlight-webgl |
| --- | --- | ---: | ---: |
| graphspotlight | per create and destroy (KB) | 3.38 |  |
| graphspotlight-webgl | per create and destroy (KB) |  | 0.98 |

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
| download | package angular (KB) | 25.9 |
| download | package core (KB) | 30.2 |
| download | package editing (KB) | 43.3 |
| download | package engine (KB) | 279 |
| download | package export-browser (KB) | 199 |
| download | package interactions (KB) | 82 |
| download | package layer-density (KB) | 5.69 |
| download | package layer-minimap (KB) | 8.69 |
| download | package layout-elk (KB) | 9.9 |
| download | package layout-webgl (KB) | 6.13 |
| download | package layouts (KB) | 241 |
| download | package react (KB) | 37.1 |
| download | package renderer (KB) | 272 |
| download | package renderer-webgl (KB) | 36.2 |
| download | package spatial (KB) | 19.7 |
| download | package svelte (KB) | 0.945 |
| download | package vue (KB) | 23.5 |

## Not measured

- layout-force scale-free-100000 graphspotlight-stress: over 180 s
- layout-force scale-free-100000 graphspotlight-force-atlas: over 180 s
- browser 10000 sigma: over 180 s
- browser 100000 sigma: over 180 s
