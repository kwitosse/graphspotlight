---
'@graphspotlight/react': minor
'@graphspotlight/engine': minor
---

React: draw named, nested boxes with `groups` and close them into one node with a
button. `collapsible` opens and closes the branches of a tree, runs your
`layout` again and keeps the pressed node in place. Both work with your own
state or without it. `onNodeClick` contains `groupId` for a closed group.

The engine exports the parts for other frameworks: `createGroupControlLayer`,
`createTreeControlLayer`, `createTreeCollapseFilter` and `getTreeBranches`.
`createGroupBackgroundLayer` accepts `labels` and `nestedPadding`. The first
automatic layout keeps the members of open groups together.
