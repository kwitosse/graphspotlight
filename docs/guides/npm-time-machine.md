---
title: 'npm Install History as a Graph in React'
description: See how a React example plays what npm install webpack and five other packages installed in every month since their first release.
---

# See how npm installs grew and shrank

This React example plays what `npm install webpack` installed in every month since
its first release. Packages appear and disappear in place. You can also choose gulp,
karma, eslint, mocha or express.

[Open the npm time machine](../../react/npm-time-machine/index.html) or
[view its source](../../source/examples/react/npm-time-machine/src/history-graph.tsx.html).

## Things to try

- Press play, or drag the slider to a month. The arrow keys move the slider too.
- Choose one of the **Biggest changes** to jump to that month.
- Click a package to see when it was installed, why it was there and what needed it.
- Look at **What brings the most** to see which direct dependencies add the most
  packages.
- Choose **Share** for a link to the package and month, such as
  [`#webpack@2018-03`](../../react/npm-time-machine/index.html#webpack@2018-03).

## Where the data comes from

A script reads the release dates and dependencies of each package from the public npm
registry. For the first day of each month it takes the highest stable version that was
published by then. For every dependency it takes the highest version by then that fits
the range.

This is a reconstruction, not a recording of real installs:

- Optional, peer and development dependencies are left out.
- Several versions of one package count as one package.
- Versions that were removed from the registry are missing.
- The highest version is not always the one that npm installed by default at the time.
- Changes within a month show up at the start of the next one.

## Refresh the data

The results are saved with the example, so the page does not call the registry. To
work them out again, run this from the root of the repository:

```sh
pnpm build
node examples/react/npm-time-machine/update-data.mjs
pnpm exec prettier --write examples/react/npm-time-machine/src/data
```

Add names such as `webpack gulp` after the first command to refresh only those. The
script keeps registry answers in the `npm-time-machine` folder of your system's
temporary files. Delete that folder to load new releases.

To add another package, run the script with its name and add it to `packageNames` and
`loaders` in `history.ts`.

## How it works

| File                                                                                           | What it does                                              |
| ---------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| [`update-data.mjs`](../../source/examples/react/npm-time-machine/update-data.mjs)              | Works out the installed packages from the npm registry    |
| [`history.ts`](../../source/examples/react/npm-time-machine/src/history.ts)                    | Turns the saved months into a graph and finds the changes |
| [`history-graph.tsx`](../../source/examples/react/npm-time-machine/src/history-graph.tsx.html) | Draws the graph with its timeline and colors new packages |
| [`panel.tsx`](../../source/examples/react/npm-time-machine/src/panel.tsx)                      | Shows the count, the biggest changes and one package      |
| [`app.tsx`](../../source/examples/react/npm-time-machine/src/app.tsx)                          | Connects the graph, the panel and the link to share       |

Each package and dependency has a list of spans that say when it was installed. The
graph holds all of them, from every month. One line inside `Graph` adds the slider,
the play button and the filter:

```tsx
<GraphTimeline<Installed> nodeTime={(node) => node.data?.spans} />
```

The example also sets the times of the dependencies, the range and the text for a
month. See [the timeline guide](./timeline.html) for all options.

- The script also arranges all packages once and saves their places. The graph appears
  at once, and nothing moves when the month changes.
- The panel holds the main facts of the graph as text and works with the keyboard and
  screen readers.
- With reduced motion, the page opens at the latest month and does not play by itself.
