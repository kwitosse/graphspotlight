---
title: 'Build an npm Dependency Explorer in React'
description: See how a React example resolves npm packages in the browser and draws them as an interactive graph with paths, sizes and duplicate versions.
---

# Explore the dependencies of an npm package

This React example shows every package that comes with an npm package, why each
one is there and how much it adds.

[Open the npm explorer](../../react/npm-explorer/index.html) or
[view its source](../../source/examples/react/npm-explorer/src/package-graph.tsx.html).

## Things to try

- Type a package name, for example `express`. `react@18`, an install command and a
  link to npmjs.com work too.
- Click a circle. The graph shows what leads to this package and what it needs, and
  dots run along the shortest way to it.
- Choose **Deprecated** or **Several versions** to find these packages in the graph.
- Double-click a circle to explore that package on its own.
- Choose **Your package.json** to see your own project. You can also drop the file on
  the page.
- Choose **Share** for a link to the package, its version and your selection.

## What the numbers mean

- The tree contains what npm would install today: dependencies and required peer
  dependencies. Optional dependencies are left out, because npm picks them by
  operating system.
- A link keeps the version of the package you searched for. The versions below it
  are chosen again when someone opens the link, so they can be newer.
- "What each dependency adds" counts the dependency and every package that would go
  away with it. Packages that something else needs as well are not counted, so the
  rows do not add up to the total.
- Sizes are the unpacked sizes from the registry. Older packages do not report one.
- The explorer stops at 800 packages and says so.

## How it works

| File                                                                                       | What it does                                                        |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| [`registry.ts`](../../source/examples/react/npm-explorer/src/registry.ts)                  | Reads the npm registry, with a queue, a cache and retries           |
| [`resolve.ts`](../../source/examples/react/npm-explorer/src/resolve.ts)                    | Chooses versions and collects the tree                              |
| [`project.ts`](../../source/examples/react/npm-explorer/src/project.ts)                    | Reads your own `package.json`                                       |
| [`insights.ts`](../../source/examples/react/npm-explorer/src/insights.ts)                  | Finds paths, deprecated packages, several versions and added weight |
| [`rings.ts`](../../source/examples/react/npm-explorer/src/rings.ts)                        | An own layout that puts each level on a ring                        |
| [`package-graph.tsx`](../../source/examples/react/npm-explorer/src/package-graph.tsx.html) | Draws the graph and highlights the selection                        |

- An own layout is an object with a `run` method that returns positions. The
  explorer passes the result to `animateLayoutResult`, so packages move from the
  middle to their ring.
- Style rules set color and size from the data. A selection only changes
  `highlight` and `selection`, so nothing moves.
- The list in the panel holds the same facts as the graph and works with the
  keyboard and screen readers.

## Data and privacy

The page starts with a saved tree and contacts nobody. Once you type a name or open
a shared link, your browser asks `registry.npmjs.org` directly.

Your own `package.json` stays in your browser. npm is asked about each package in it
by name, private names included, so remove lines that npm should not see. A tree from
your own file has no share link, and its names never appear in the address.

If your site sets a
Content Security Policy, allow it:

```text
connect-src 'self' https://registry.npmjs.org
```
