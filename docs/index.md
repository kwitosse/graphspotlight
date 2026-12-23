---
layout: page
title: Developer guides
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

## Choose a path

<div class="start-paths">
  <a href="/docs/getting-started/vanilla.html"><strong>JavaScript / TypeScript →</strong><span>Mount the graph on a Canvas and listen for selections.</span></a>
  <a href="/docs/getting-started/react.html"><strong>React →</strong><span>Render the same data with the Graph component and callbacks.</span></a>
</div>

## Install the alpha

[Install the npm alpha and run a starter](/getting-started/isolated-consumers.html#run-the-starter-in-a-new-project).
All 23 SDK packages are available at `0.1.0-alpha.1` under `@alpha`.
You can also [build from source](/getting-started/#build-from-a-source-checkout)
or [install supplied preview tarballs](/getting-started/isolated-consumers.html#install-a-supplied-preview-in-your-app).
See [project status](/project-status.html) for supported workflows.

## Reference

<p v-if="$frontmatter.historyLink">
  <a :href="$frontmatter.historyLink">Read the development changelog</a> for
  milestones and upgrade notes.
</p>

- [Browse examples](/examples/) to find a working graph for your use case.
- [Find an API by task](/api/tasks.html) and check the exact signature.
- [Use Node, SSR and precomputed layouts](/headless-artifacts.html) outside the browser.
- [Read the JSON contracts and executable recipe](/concepts/machine-readable-docs.html) or open the [agent discovery index](/agents.html).

</div>
