---
title: Accessible Search and List for a Graph
description: Add a labelled search, node and edge lists and selection checkboxes beside a graph for keyboard and screen reader users.
---

# Graph companion list

`attachGraphCompanion` adds labeled search, native lists, focus buttons and selection checkboxes beside a graph. Use it with a `createGraphExploration` controller so people can reach graph items without pointing at the Canvas.

The React, Vue, Svelte and Angular components already contain
[a hidden item list](./accessibility-and-input.md#built-in-item-list). Add the
companion when people need a visible list with search, for example in a large graph.

In React, render `<GraphCompanion view={view} />` and pass the view that
`<Graph onReady>` supplies. It creates the controller, keeps one shared
selection and calls `onSelectionChange`. Space or Enter on a name selects the
item. Each checkbox adds an item to the selection.

- `selectionMode="single"` shows radio buttons, and a choice replaces the
  selection like a click on the graph. Use it when your app shows the details of
  one item.
- `edges={false}` lists only nodes. Otherwise edges without a label are named by
  their nodes, such as "Gateway → Orders".
- Search covers IDs, labels and the texts and numbers in `data`. Pass
  `searchText={(node) => …}` to choose the text that finds a node.

<a href="/storybook/?path=/story/graph-companion--add-list-in-react" target="_self">Try the React list</a>.

See how to wire source and interaction changes in the
[exploration guide](./reusable-exploration.md).

```ts
import { attachGraphCompanion } from '@graphspotlight/interactions'

const detach = attachGraphCompanion(companionElement, exploration, {
  label: 'Service connections',
  searchLabel: 'Find a service or connection',
  pageSize: 25
})

// On unmount, before destroying exploration:
detach()
```

By default each row has a button that focuses the item and a checkbox that
selects it. Pass `compact: true` to combine both in one control that also reacts
to Enter. With `singleSelection: true` in the `createGraphExploration` options,
rows get radio buttons and a choice replaces the selection.
<a href="/storybook/?path=/story/graph-companion--choose-one-item" target="_self">Try the single-choice list</a>.

Omit `pageSize` to display every match. A supplied size must be a positive
safe integer. One page covers both node and edge results in controller order.
Within each page, the native node list comes first in the Tab order, followed
by the native edge list. The status announces the range and total
matches, including hidden matches. Search still queries the entire source
through the controller. Paging bounds rendered rows and their keyboard stops.
The controller still computes and counts all matches.

Changing pages preserves logical graph focus and selection. A query change
returns to the first page. If source results shrink, the companion clamps the
page to the last remaining page. When a focused row disappears or becomes
disabled, focus returns to the search field. At a page boundary a focused
pager button hands focus to the other button if available, then to search if
neither button is available. Tab follows normal document order.

When source edges share a label, the companion adds their endpoints and
direction to the visible button text, the accessible control names and the
focused-edge status. Same-label parallel edges also show their stable edge IDs.
The companion checks the completed names across all source edges. When two
names still match, it qualifies the generated name with the stable edge ID.
Unique source labels keep their short names. These details stay attached to the
edge across search, visibility changes and reordering. With a structural
controller, the companion checks the current result set and uses stable IDs to
qualify repeated labels.

Try the <a href="/storybook/?path=/story/graph-companion--distinguish-connections" target="_self">same-label connections</a>
and <a href="/storybook/?path=/story/graph-companion--page-results" target="_self">1,999-result paging</a>
stories. Each includes a runnable, copyable TypeScript recipe.
