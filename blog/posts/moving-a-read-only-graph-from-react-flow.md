---
title: When to move a read-only graph from React Flow to Canvas, and when to stay
description: What changes when a graph comes from data and nobody edits it, with the same small service map in both libraries, and what you lose by moving.
date: 2026-12-23
topic: Migration
cover: /blog/media/moving-a-read-only-graph-from-react-flow/cover.webp
coverAlt: The same six services in both libraries. On the left, React Flow draws boxes with connection points and curved lines. On the right, GraphSpotlight draws circles with labels below and straight arrows.
---

You show a service map or a dependency graph in React Flow. The nodes come from an API, users click them to read details, and nobody draws a connection by hand. Your code computes positions, turns records into nodes and keeps arrays in state.

For a graph like that, a library that takes data and draws it on a Canvas can be a better fit. It can also be a step backwards. This post compares React Flow with GraphSpotlight, the Canvas library this blog belongs to, so read it with that in mind. "React Flow" means `@xyflow/react` 13.1.0 throughout.

## Stay with React Flow if one of these is true

- **Users build the graph.** They drag connections between handles, or add and edit nodes. React Flow is made for this. Editing in GraphSpotlight is a separate, experimental package.
- **Your nodes contain React.** Forms, buttons, menus and charts work inside a React Flow node, because a custom node is a React component.
- **You want nodes in the DOM.** Every React Flow node on screen is an HTML element that you can style with CSS and find in a test. By default, nodes and edges can be reached with Tab and selected with Enter or Space.
- **You need a stable API.** GraphSpotlight is a public alpha, and its APIs can change.

If the graph is small, works well and rarely changes, that is also a good reason to leave it alone.

Moving is worth a try when the graph comes from data, needs an automatic layout, and is there to be read.

## What changes in your code

**Nodes become data plus drawing rules.** In React Flow, you write a component for a node. On a Canvas there is no element for each node. You pass data and describe how it looks: a color for a status, a shape for a type.

**Positions become optional.** A React Flow node has a required `position`. The library has no layout of its own, so many apps call Dagre or ELK first. GraphSpotlight includes layouts, and you pass one as a prop. You can also keep the positions you have.

**The view keeps its own state.** With a controlled React Flow graph, dragging and selecting arrive as changes, and you apply them to your `nodes` array. GraphSpotlight keeps positions and selection inside the view. When new data arrives, it matches nodes by ID, and an update policy decides whether the known ones may move. IDs therefore have to stay the same between updates.

## The same map in both libraries

Our repository contains one small example in both versions: six made-up services, colored by status, with a button that adds a seventh. The cover picture shows both pages with the same data.

This is the main part of the React Flow version, without imports and state:

```tsx [before.tsx]
const width = 150
const height = 40
const colors = { ok: '#16a34a', slow: '#d97706', down: '#dc2626' }

// React Flow draws nodes where you put them. Dagre computes the positions.
function arrange(nodes: Node<Service>[], edges: Edge[]) {
  const graph = new dagre.graphlib.Graph().setDefaultEdgeLabel(() => ({}))
  graph.setGraph({ rankdir: 'TB' })
  nodes.forEach((node) => graph.setNode(node.id, { width, height }))
  edges.forEach((edge) => graph.setEdge(edge.source, edge.target))
  dagre.layout(graph)
  return nodes.map((node) => {
    const { x, y } = graph.node(node.id)
    return {
      ...node,
      position: { x: x - width / 2, y: y - height / 2 },
      style: { width, height, borderColor: colors[node.data.status] }
    }
  })
}

// In the component:
return (
  <ReactFlow
    nodes={nodes}
    edges={edges}
    onNodesChange={onNodesChange}
    onEdgesChange={onEdgesChange}
    defaultEdgeOptions={defaultEdgeOptions}
    onNodeClick={(_event, node) =>
      setDetails(`${node.data.label}: ${node.data.status}`)
    }
    nodesConnectable={false}
    fitView
  />
)
```

In the GraphSpotlight version, the layout is a prop and the status color is a style rule:

```tsx [after.tsx]
const colors = { ok: '#16a34a', slow: '#d97706', down: '#dc2626' }

// Keep style rules outside the component, or memoize them.
const layout = createHierarchicalLayout({ nodeSpacing: 120 })
const styleRules: GraphStyleRules<Service> = {
  nodes: [
    {
      id: 'status',
      appearance: (node) => ({
        node: { fill: colors[node.data?.status ?? 'ok'] }
      })
    }
  ]
}

// In the component:
const graph = useMemo(() => fromReactFlow(nodes, edges), [nodes, edges])

return (
  <Graph
    className="graph"
    graph={graph}
    layout={layout}
    styleRules={styleRules}
    graphUpdatePolicy="preserve"
    fitToViewOnLayout={{ padding: 32, extent: 'rendered' }}
    ariaLabel="Service map"
    onSelectionChange={({ selectedNodeIds }) => {
      const data = nodes.find(({ id }) => id === selectedNodeIds[0])?.data
      setDetails(data ? `${data.label}: ${data.status}` : 'Select a service.')
    }}
  />
)
```

`fromReactFlow` is a short function you copy into your app. It moves `data.label` to `label` and leaves positions out unless you ask for them. React Flow stores a node's top left corner by default and GraphSpotlight its center, so the function converts that too. The [migration guide](/docs/migrations/react-flow.html) has it, along with both complete files.

One detail applies to both libraries: open the details panel from the selection callback. `onNodeClick` doesn't run when someone selects a node with the keyboard. Our React Flow example has that gap, and React Flow's own `onSelectionChange` closes it.

## What happens when a node arrives

The button adds a Payments service that Checkout calls. The two versions react differently:

![Two versions of the service map after Payments was added. On the left, Payments sits in the row below Checkout and five services have moved. On the right, the old services are in place and Payments sits above Checkout.](/blog/media/moving-a-read-only-graph-from-react-flow/after-adding-a-node.webp 'Both example pages after adding Payments, cropped to the graph.')

On the left, the app runs Dagre again. The result is a clean hierarchy, but five of the six existing services moved. On the right, `graphUpdatePolicy="preserve"` kept all six in place. The price is visible: Payments ended up above Checkout, although every other arrow points down.

This follows from how the two examples are written. In React Flow, you can keep the old positions and place the new node yourself. In GraphSpotlight, without that prop, the whole graph is arranged again. We wrote about [this trade-off](/blog/adding-nodes-without-moving-the-graph/) in more detail.

## What you lose

- **JSX in nodes.** A label that is a React element has to become text. You can place [HTML cards](/docs/concepts/measured-html-nodes.html) over nodes, but they are an extra layer with limits, and the normal PNG export leaves their content out.
- **CSS on nodes.** Class names have no effect on a Canvas. Colors, shapes and sizes move to [style rules](/docs/guides/styling.html).
- **Ready-made parts.** React Flow ships `Controls`, `Background`, `NodeResizer`, `NodeToolbar` and `MiniMap`. GraphSpotlight has a separate [minimap package](/docs/concepts/minimap.html), which you attach to the engine yourself. Toolbars around the graph are up to your app.
- **An element per node.** Tests that look for a node's text in the page need changing. The `Graph` component adds a hidden list of nodes and edges, which tests and the keyboard can use. It is one Tab stop, and the arrow keys move inside it. We have tested it in Chromium, but not with real screen readers.
- **Positions in your array.** If you save positions, you have to read them from the graph view first.

Parent nodes need a decision as well. The converter turns them into ordinary nodes, and you set up [groups](/docs/concepts/nested-groups.html) separately.

## Try it with one screen

Choose one read-only screen and leave your editors in React Flow. Both libraries can live in the same app. Install the packages the example uses:

```sh
npm install @graphspotlight/react @graphspotlight/layouts @graphspotlight/engine
```

Then copy the converter from the [migration guide](/docs/migrations/react-flow.html), pass in your current nodes and edges, and go through the list above with your own data. If you miss something on it every day, React Flow is the better choice for that screen. The [comparison page](/docs/compare/react-flow.html) covers more differences.

_Drafted with AI assistance. The code samples and numbers were run before publishing._
