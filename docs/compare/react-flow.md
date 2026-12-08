---
sidebar: false
title: GraphSpotlight vs React Flow
description: Compare GraphSpotlight and React Flow for dependency graphs, workflow editors, custom React nodes and automatic layout.
---

# GraphSpotlight vs React Flow

GraphSpotlight fits a dependency view driven by application data. React Flow
fits a React workflow canvas where users create and connect interactive nodes.

## When React Flow fits

Consider a pipeline builder where each step has a form, several named inputs
and outputs, and rules for which steps can connect. React Flow lets you supply
React components as nodes and place handles for connections. It also documents
keyboard selection and movement of focused nodes. The maintainers’ examples add automatic
positioning with Dagre or ELK. [Custom nodes](https://reactflow.dev/learn/customization/custom-nodes) · [Handles](https://reactflow.dev/learn/customization/handles) · [Keyboard accessibility](https://reactflow.dev/learn/advanced-use/accessibility) · [Dagre layout](https://reactflow.dev/examples/layout/dagre) · [ELK layout](https://reactflow.dev/examples/layout/elkjs)

The `@xyflow/react` library is MIT-licensed. The optional Pro subscription offers
advanced examples, prioritized issues and direct support on qualifying plans.
[Project license](https://github.com/xyflow/xyflow/blob/main/LICENSE) · [React Flow Pro](https://reactflow.dev/pro)

## When GraphSpotlight fits

Consider a service map populated from an API, with new neighbors appearing after
the user expands a service. GraphSpotlight's framework-independent engine and
React binding let the host decide when to run a layout, place new items while
keeping known nodes fixed, and focus the new nodes as a separate action. The
app can pair Canvas with a semantic list or detail panel. Check the measured
HTML node contract if the design relies on rich node content. [Layout update policy](../concepts/layout-updates.md) · [Measured HTML nodes](../concepts/measured-html-nodes.md)

GraphSpotlight's library code is MIT-licensed and available as a development
preview. Budget for application controls, accessibility and upgrade checks.
[Project status](../project-status.md)

## Try a graph update

1. Open [Layout Updates with Thin React](../../react/layout-updates/index.html)
   and choose **Load Gateway neighbors**.
2. Observe where the new services land and whether the existing positions and
   viewport retain their context. Choose **Focus new nodes explicitly** to
   separate camera movement from the data update.
3. Try [the same layout update in Vanilla TypeScript](../../vanilla/layout-updates/index.html).
   For an authoring requirement, use the React Flow custom node guide to build
   one editable step with named handles and attach a layout engine if needed.

Maintainer documentation checked **December 8, 2026**. [React Flow documentation](https://reactflow.dev/learn)

Written by the GraphSpotlight project. [All comparisons](./)
