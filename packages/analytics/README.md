# @graphora/analytics

Purpose:

- optional graph analysis helpers for visual exploration workflows

Depends on:

- `@graphora/core`

Public entrypoint:

- `@graphora/analytics`

Included helpers:

- deterministic degree metrics
- weakly connected components
- breadth-first traversal
- unweighted shortest path

Use these helpers with public `GraphSnapshot` values from `@graphora/core`.
Results are plain node IDs or metrics that applications can feed into styling,
sizing, highlighting, path tracing, labels, or examples.

Examples:

- planned for a later visual analytics example once the docs/catalog needs a
  browser-visible workflow

Non-goals:

- renderer, engine, interaction, React, or Graphology dependencies
- weighted shortest paths
- centrality, PageRank, or community detection
- Cytoscape.js-style algorithm breadth
- worker execution or benchmark harnesses
