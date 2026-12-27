---
title: 'Fraud Investigation Graph in React'
description: See how a React example opens a fraud case step by step, follows money through time and finds accounts that share devices.
---

# Investigate a fraud case as a graph

This React example shows accounts, payments and shared devices as a graph. It starts
with one alert and opens the rest of the case step by step.

[Open the fraud investigation](../../react/fraud-investigation/index.html) or
[view its source](../../source/examples/react/fraud-investigation/src/graph-view.tsx.html).

The case is invented. No person, company, bank or payment in it is real.

## Things to try

- Choose **Walk me through the case** for the whole story in six steps.
- Double-click a party with a number, such as **+3**, to open its neighbors.
- Select an account and choose **Follow the money** or **Trace it back**.
- Press play below the graph to watch the payments arrive day by day.
- Drag the two handles below the graph to see only the payments of some days. The
  blue bars show when the selected account was active. The sums on the arrows
  always cover the whole case.
- Open **Groups** to see which accounts belong together. Close or open a group with
  the button on its box.
- Hide kinds of parties, or raise **Payments from** to leave only large sums.
- Add accounts to the case file and download it as CSV, or save the graph as an image.

## How the money is followed

A plain path search ignores time. It would connect a payment from Monday with money
that arrived on Friday. The example follows two rules instead:

1. A payment counts if it left within 48 hours after money of the trace came in.
2. It counts only up to the sum that came in.

This is a simple model for a demo. When several sources mix in one account, there are
other accepted ways to split the money, and each gives other sums.

## Where the red color comes from

An account is red when at least two of four rules apply:

| Rule            | Applies when                                                                  |
| --------------- | ----------------------------------------------------------------------------- |
| Passes on money | It received 1,000 euros or more, and at least 80 % of it left within 48 hours |
| Shared device   | At least two other accounts use one of its devices                            |
| New account     | Its first money came in less than 30 days after opening                       |
| Round trip      | It received 1,000 euros or more, and money that left it came back             |

The rules and limits are examples. They are not advice, and a red account is a
reason to look closer, not proof. The third alert shows a case where nothing is wrong.

## How it works

| File                                                                                        | What it does                                           |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| [`sample.ts`](../../source/examples/react/fraud-investigation/src/sample.ts)                | Creates the invented case                              |
| [`case.ts`](../../source/examples/react/fraud-investigation/src/case.ts)                    | Follows money, checks the rules, finds groups, filters |
| [`graph-view.tsx`](../../source/examples/react/fraud-investigation/src/graph-view.tsx.html) | Draws the graph with its three views and the timeline  |
| [`panel.tsx`](../../source/examples/react/fraud-investigation/src/panel.tsx)                | Shows the details as text                              |
| [`tour.ts`](../../source/examples/react/fraud-investigation/src/tour.ts)                    | The six steps of the walkthrough                       |
| [`app.tsx`](../../source/examples/react/fraud-investigation/src/app.tsx)                    | Holds the state that the graph and the panel share     |

- The app keeps a set of opened parties and passes only those to `Graph`. With
  `graphUpdatePolicy="preserve"`, new ones appear next to their neighbors.
- `GraphTimeline` reads the time of each payment from the edges and shows a range
  of days. See [the timeline guide](./timeline.md#select-a-time-range).
- To find single paths where each payment follows the one before it, use
  [`findPaths`](./analytics.md#find-paths-in-time-order).
- The groups come from `optimizeModularity` in the
  [analytics package](./analytics.md). Shared devices weigh more than payments, and
  payments to shops hardly count.
- `groups` and `collapsedGroupIds` draw the boxes and close the groups without
  warning signs.

To use your own data, replace `createSampleCase()` with a function that returns the same
`CaseData`. For large cases, load neighbors from your server when someone opens a party,
and run the analysis there.
