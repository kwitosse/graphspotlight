---
layout: home

hero:
  name: Developer guides
  text: Build your first graph.
  tagline: Start with three services. Select a dependency, add a node, and take the same JavaScript or React code into your app.
  actions:
    - theme: brand
      text: Create your first graph
      link: /getting-started/
    - theme: alt
      text: Browse examples
      link: /examples/

features:
  - title: Load your data
    details: Turn your nodes, dependencies or business records into a graph.
    link: /guides/data.html
  - title: Choose a layout
    details: Arrange a network in a circle, grid, force layout or hierarchy.
    link: /guides/layouts.html
  - title: Make it interactive
    details: Add selection, dragging, pan and zoom to your graph.
    link: /guides/interactions.html
---

## Choose a path

<div class="start-paths">
  <a href="/docs/getting-started/vanilla.html"><strong>JavaScript / TypeScript →</strong><span>Try the live starter, then run the same code in your app.</span></a>
  <a href="/docs/getting-started/react.html"><strong>React →</strong><span>The same three-node graph using the Graph component.</span></a>
</div>

## Preview availability

Examples run in the assembled local site. From an authorized checkout, run
`pnpm site:build` and serve `dist/site`. To start your own app, use a set of
[matching preview tarballs](/getting-started/isolated-consumers.html#run-the-starter-in-a-new-project).
Building the full site from source requires repository access. Packages are not published to npm and their APIs
are not stable. See [project status](/project-status.html) for implemented
capabilities and current limits, or [browse the examples](/examples/).

For local package consumers, see [Node, SSR and artifact adoption](/headless-artifacts.html).

For machine-readable integration, use the [JSON contracts and executable recipe](/concepts/machine-readable-docs.html) and [agent discovery index](/agents.html).

Looking for a function? [Find an API by task](/api/tasks.html) connects selected
public symbols with guides and exact signatures.
