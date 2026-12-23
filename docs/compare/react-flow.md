---
sidebar: false
---

# GraphSpotlight or React Flow

**Evaluate React Flow** when users build or edit a flow: workflow builders,
pipelines, node-based editors. React Flow is an MIT-licensed React library
(`@xyflow/react`). Nodes are React components, so forms, buttons and charts
live inside them. Handles act as ports, and each edge is an SVG path with
built-in bezier, smoothstep, step and straight types. It ships Background,
Controls, MiniMap, NodeResizer and NodeToolbar components. Nodes and edges are
keyboard-focusable by default; Enter or Space selects and arrow keys move a
selected node. React Flow does not include its own layout: the docs point to
Dagre, D3-Hierarchy, D3-Force and ELK. A paid React Flow Pro subscription funds
the project and adds Pro examples and support; on November 27, 2026 the site
listed Starter at USD 169 and Professional at USD 289 per month, Enterprise on
request.
[Core concepts](https://reactflow.dev/learn/concepts/terms-and-definitions) ·
[Layouting](https://reactflow.dev/learn/layouting/layouting) ·
[Accessibility](https://reactflow.dev/learn/advanced-use/accessibility) ·
[React Flow Pro](https://reactflow.dev/pro)

**Evaluate GraphSpotlight** when the product is a read-oriented network or dependency
view that needs automatic layout. GraphSpotlight's engine draws nodes and edges on
Canvas and ships force, hierarchical, tree, radial, grid and constrained DAG
layouts, plus incremental placement when new data arrives. Selection, picking
and controlled updates work the same in Vanilla TypeScript and React.
[Measured HTML nodes](../concepts/measured-html-nodes.md) exist for card-like
content, but node content is not a general React component tree. GraphSpotlight's
library code is MIT. The SDK is available as `0.1.0-alpha.1` under the
npm `@alpha` tag. Test upgrades in your application.

## Choose React Flow when

- Users create nodes, drag connections between ports and edit the result.
- Each node is a small React UI with inputs, and the app is React only.
- You want a large set of editor examples and an optional paid support channel.

## Choose GraphSpotlight when

- The graph comes from data, not from users drawing it, and must be laid out
  automatically, including when new nodes arrive.
- You want the same SDK in a Vanilla TypeScript and a React app.
- You can [install the npm alpha](../getting-started/isolated-consumers.md#run-the-starter-in-a-new-project) or build from source.

## Try the same task in both

Load ten services with directed calls. In React Flow, start from the
[Quick Start](https://reactflow.dev/learn) and add the
[Dagre example](https://reactflow.dev/examples/layout/dagre) to position nodes.
In GraphSpotlight, run the [Vanilla or React starter](../getting-started/) and click
**Gateway → Orders**. Then add a node and check where it lands and whether the
existing layout stays readable. React Flow nodes and edges use `id`, `source`
and `target` with node `position` and `data`, which map onto GraphSpotlight's raw
graph fields. The [migration guide](../migrations/react-flow.md) has a function that
converts them and the same graph in both libraries.

## Checked versions

Checked on **November 27, 2026** against `@xyflow/react` **13.0.3** (npm
`latest`, released November 23, 2026) and the React Flow 13 documentation at
[reactflow.dev](https://reactflow.dev/learn). React Flow 13.0.0 was released on
November 16, 2026 with breaking changes; see the
[release notes](https://reactflow.dev/whats-new/2026-11-16). Capabilities above
come from that documentation. This page makes no performance comparison.
Measure both with your graph's shape and target devices.
