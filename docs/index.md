---
title: Developer Guides
description: Learn to load nodes and edges, choose a layout, style a graph and handle clicks in TypeScript or React. Start with a quickstart or find a topic.
layout: page
sidebar: false
aside: false
pageClass: docs-home

# Shown on the start page next to the links of each menu group.
areas:
  Getting started: Install the packages, draw a first graph and map your own records.
  Graph data: Load records, keep IDs stable and update without losing context.
  Nodes and edges: Style shapes, icons, labels, HTML cards and routed edges.
  Layouts: Choose hierarchies, networks, org charts, family trees, lanes, Sankey and more.
  Groups: Nest, expand and collapse groups or open one as its own view.
  Interaction and filtering: Add ready-made search, filters, a path finder, a table, a minimap and a timeline.
  Analysis: Find paths, cycles, communities and missing edges. Compare two versions.
  Editing, import and export: Edit with undo. Open CSV, Mermaid, Neo4j and GraphML. Save PNG, SVG, PDF and video.
  Maps and 3D: Draw on MapLibre, Leaflet or another map, or show heights in 3D.
  Frameworks and performance: Use React, Vue, Svelte or Angular. Run layouts in workers.
  Recipes: Complete solutions for one task, with source code.
  Troubleshooting and support: Fix a graph that is blank, slow or incomplete.
  API reference: Find an API by task or look up an exact signature.
---

<script setup>
import DocsStart from './.vitepress/theme/components/DocsStart.vue'
</script>

<DocsStart>

## Status and changes

All 25 SDK packages are available on npm as `0.1.0-alpha.8`. To try a starter in
a new project, [install the npm alpha](/getting-started/isolated-consumers.html#run-the-starter-in-a-new-project).
[Project status](/project-status.html) lists the supported workflows and current
limits.
<span v-if="$frontmatter.historyLink"><a :href="$frontmatter.historyLink">Read the development changelog</a>
for milestones and upgrade notes.</span>

</DocsStart>
