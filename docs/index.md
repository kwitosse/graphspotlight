---
title: Developer Guides
description: Learn to load nodes and edges, choose a layout, style a graph and handle clicks in TypeScript or React. Start with a quickstart or find a topic.
layout: page
aside: false

hero:
  name: Developer guides
  text: Build your <em>first graph.</em>
  tagline: Connect three services, inspect a dependency and add a payment service without losing your selection. Try it in TypeScript or React.
  actions:
    - theme: brand
      text: Create your first graph
      link: /getting-started/
    - theme: alt
      text: How it works
      link: /concepts/how-it-works.html

features:
  - title: Load your data
    details: Turn business records into nodes and edges with stable IDs.
    link: /guides/data.html
  - title: Choose a layout
    details: Compare circular, grid, force and hierarchical layouts.
    link: /guides/layouts.html
  - title: Make it interactive
    details: Handle selections, let users drag nodes and control the camera.
    link: /guides/interactions.html
---

<div class="vp-doc overview-body">

## Choose a quickstart

<div class="start-paths">
  <a href="/docs/getting-started/vanilla.html"><strong>TypeScript →</strong><span>Mount a graph on a Canvas and listen for selections.</span></a>
  <a href="/docs/getting-started/react.html"><strong>React →</strong><span>Render the same data with the Graph component and callbacks.</span></a>
</div>

[Install the npm alpha](/getting-started/isolated-consumers.html#run-the-starter-in-a-new-project)
to run a starter in a new project. All 23 SDK packages are available at
`0.1.0-alpha.3`. [Project status](/project-status.html) lists the
supported workflows and current limits.

## Find a topic

<div class="topic-list">
  <a href="/docs/guides/data.html"><strong>Graph data</strong><span>Load records, keep IDs stable and update without losing context.</span></a>
  <a href="/docs/guides/styling.html"><strong>Nodes and edges</strong><span>Style shapes, icons, labels, HTML cards and routed edges.</span></a>
  <a href="/docs/guides/layouts.html"><strong>Layouts</strong><span>Choose hierarchical, tree, ring, grid or force layouts.</span></a>
  <a href="/docs/concepts/nested-groups.html"><strong>Groups</strong><span>Nest, expand and collapse groups or open one as its own view.</span></a>
  <a href="/docs/guides/interactions.html"><strong>Interaction and filtering</strong><span>Handle selection, search, filters, a minimap and saved views.</span></a>
  <a href="/docs/guides/analytics.html"><strong>Analysis</strong><span>Find paths, cycles and communities. Compare two versions.</span></a>
  <a href="/docs/guides/editing.html"><strong>Editing, import and export</strong><span>Edit with undo. Exchange CSV, GraphML, GEXF, PNG and SVG.</span></a>
  <a href="/docs/guides/maplibre-overlay.html"><strong>Maps and 3D</strong><span>Draw on a MapLibre map or show heights in 3D.</span></a>
  <a href="/docs/concepts/react.html"><strong>Frameworks and performance</strong><span>Use React, Vue, Svelte or Angular. Run layouts in workers.</span></a>
</div>

## Examples and reference

- [Browse examples](/examples/) with live demos and source code.
- [Find an API by task](/api/tasks.html) or look up an exact signature.
- [Troubleshoot a graph](/troubleshooting.html) that is blank, slow or incomplete.
- [Set up a coding agent](/getting-started/agent-start.html) with the installed packages.

<p v-if="$frontmatter.historyLink">
  <a :href="$frontmatter.historyLink">Read the development changelog</a> for
  milestones and upgrade notes.
</p>

</div>
