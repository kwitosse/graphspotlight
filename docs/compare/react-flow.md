---
title: GraphSpotlight vs. React Flow
description: React Flow is for building and editing flows with React nodes. GraphSpotlight is for exploring graphs that come from data. When to choose each.
---

# GraphSpotlight or React Flow

React Flow is made for building and editing flows. GraphSpotlight is made for
exploring graphs that come from data.

## What React Flow offers

React Flow is an MIT-licensed React library (`@xyflow/react`) for workflow
builders, pipelines and node-based editors. Nodes are React components, so forms,
buttons and charts live inside them. Handles act as ports, and each edge is an
SVG path with built-in bezier, smoothstep, step and straight types.

It ships Background, Controls, MiniMap, NodeResizer and NodeToolbar components.
Nodes and edges are keyboard-focusable by default; Enter or Space selects and
arrow keys move a selected node. React Flow does not include its own layout: the
docs point to Dagre, D3-Hierarchy, D3-Force and ELK.

The library is free. An optional React Flow Pro subscription funds the project
and adds examples and support. On December 23, 2026 the site listed Starter at
$169 and Professional at $289 per month, Enterprise on request.
[Core concepts](https://reactflow.dev/learn/concepts/terms-and-definitions) ·
[Layouting](https://reactflow.dev/learn/layouting/layouting) ·
[Accessibility](https://reactflow.dev/learn/advanced-use/accessibility) ·
[React Flow Pro](https://reactflow.dev/pro)

## What GraphSpotlight offers

GraphSpotlight is for a network or dependency view that people read rather than
edit, and that needs automatic layout. Its engine draws nodes and edges on Canvas and ships force, hierarchical, tree, radial, grid and constrained DAG
layouts, plus incremental placement when new data arrives. Selection, picking
and controlled updates work the same in Vanilla TypeScript and React.
[Measured HTML nodes](../concepts/measured-html-nodes.md) exist for card-like
content, but node content is not a general React component tree. GraphSpotlight's
library code is MIT. The SDK is an alpha on npm, so test upgrades in your
application.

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

Checked on **November 27, 2026** against the React Flow 13 documentation at
[reactflow.dev](https://reactflow.dev/learn). Version and Pro prices were checked
again on **December 23, 2026**: npm `latest` was `@xyflow/react` **13.1.0**.
React Flow 13.0.0 was released on November 16, 2026 with breaking changes; see the
[release notes](https://reactflow.dev/whats-new/2026-11-16). Capabilities above
come from that documentation. This page makes no performance comparison.
Measure both with your graph's shape and target devices.
