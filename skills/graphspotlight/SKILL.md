---
name: graphspotlight
description: Builds interactive node-link graphs with the GraphSpotlight npm packages (@graphspotlight/react, vue, svelte, angular or engine). Use when an app needs a network graph, service map, dependency graph, knowledge graph, org chart, tree, flow or any other view of connected data, or when code imports @graphspotlight packages. Not for bar, line or pie charts.
license: MIT
---

# GraphSpotlight

GraphSpotlight draws connected data on Canvas, with layout, pan, zoom, drag and
selection. The app keeps its data, its panels and its business logic. The library
is young and changes between versions, so do not write its API from memory.

## 1. Install and read the guide of that version

Look at the `package.json` of the app and pick one line:

| App                      | Install                                                                                                                                 | Guide in `node_modules/@graphspotlight/` | Starter                                   |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ----------------------------------------- |
| React, Next.js           | `npm install @graphspotlight/react @graphspotlight/layouts`                                                                             | `react/GUIDE.md`                         | [react.md](references/react.md)           |
| Vue, Nuxt                | `npm install @graphspotlight/vue @graphspotlight/layouts`                                                                               | `vue/GUIDE.md`                           | [vue.md](references/vue.md)               |
| Svelte, SvelteKit        | `npm install @graphspotlight/svelte @graphspotlight/layouts`                                                                            | `svelte/GUIDE.md`                        | [svelte.md](references/svelte.md)         |
| Angular                  | `npm install @graphspotlight/angular @graphspotlight/layouts`                                                                           | `angular/GUIDE.md`                       | [angular.md](references/angular.md)       |
| No framework, or another | `npm install @graphspotlight/engine @graphspotlight/renderer @graphspotlight/interactions @graphspotlight/layouts @graphspotlight/core` | `engine/GUIDE.md`                        | [typescript.md](references/typescript.md) |

Use the package manager of the app. Keep the installed version if there is one,
and give all `@graphspotlight` packages the same version. When a recipe imports from
another `@graphspotlight` package, for example the themes from `renderer`, install that
one too.

`GUIDE.md` belongs to the installed version, so it wins over this skill. It is long.
Read it like this:

1. Read "Before you write code" completely. It names the ready-made parts, for
   example search, filter, details panel, minimap, legend, timeline and groups.
2. List the recipes with `grep -n '^###* ' GUIDE.md`, then read those for your task.
3. For a prop or type that the guide leaves out, read the `.d.ts` files in `dist/`
   of the package.

The starter shows a complete small app, also before anything is installed. If there is
no `GUIDE.md`, the version is older than 0.1.0-alpha.2. Suggest an update.

With server rendering, read
[Next.js](https://graphspotlight.dev/docs/getting-started/nextjs.html),
[Nuxt](https://graphspotlight.dev/docs/getting-started/nuxt.html),
[SvelteKit](https://graphspotlight.dev/docs/getting-started/sveltekit.html) or
[Astro](https://graphspotlight.dev/docs/getting-started/astro.html).

## 2. Rules that prevent most mistakes

- The React component is `Graph` from `@graphspotlight/react`. There is no
  `GraphSpotlight`, `GraphCanvas` or `ReactGraph` component.
- Data is `{ nodes, edges }`. A node has `id`, `label` and your record in
  `data`. A fixed place is `position: { x, y }`, not `x` and `y` on the node.
  An edge has `id`, `source` and `target`. It is drawn as an arrow, unless you set
  `directed: false`.
- A `type` on a node gives all nodes of that type one color. `color` and `size`
  on a node and `color` on an edge set the look of that item. There is no `width`,
  `fill` or `shape` field. Use `styleRules`, or the style attribute shown under
  "Draw nodes as cards". The console names such a field once.
- Every node ID is unique, and every `source` and `target` names an existing
  node. Otherwise the graph is rejected with an error that names the edge.
- The graph fills its parent. Give the parent or the graph a height, or it stays
  blank.
- Create `graph`, `styleRules`, `viewFilters` and `visuals`
  outside the component or with `useMemo`. An object literal in JSX is new on
  every render and costs time.
- Set `graphUpdatePolicy="preserve"` when data is added later and known
  nodes must not move. Without it, the layout runs again when nodes or edges
  change, and the camera keeps what a person zoomed to.
  Add `makeRoom` to let nearby nodes move aside for new ones, and for cards
  that open. Do not run the layout again for an open card.
- Look for a prop or a ready-made part before you build a control, a layer, a layout
  or a path search yourself.

## 3. Choose the layout from the data

| Data                                            | Layout                                                                 |
| ----------------------------------------------- | ---------------------------------------------------------------------- |
| Calls, dependencies, steps: edges point one way | `createHierarchicalLayout({ direction: 'LR' })`                        |
| One root, every other node has one parent       | `createTreeLayout()`. For an org chart, add `leafPlacement: 'stacked'` |
| A network without a direction                   | `createForceLayout()`                                                  |
| Places or a fixed drawing                       | `position` on every node and no layout                                 |

## 4. Check the result

1. Run the type check and the production build of the app.
2. Open the page in a browser if you can. A graph that stays blank has a parent
   without a height, or data that was rejected with an error in the console.
3. Click a node, and check that the right record opens.
4. Fix the console messages from GraphSpotlight. They name the cause.
5. Say what you did not check.
