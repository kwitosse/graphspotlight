---
title: Compare Community Detection Methods
description: See how different community detection methods group the same network and pick the grouping that answers your question.
---

# Compare community boundaries on the same network

Compare how different community detection methods group the same network. Use
this to see which grouping answers your question.

<a href="../../storybook/?path=/story/community-comparison--compare-boundaries" target="_self">Open the community comparison</a>. Start with **Dense cross-links**. Both label-propagation runs put six services in one group. A cutoff of 3 yields two connected teams, which answers which services still work together using their strongest links. Lower the cutoff to 2 to reconnect them. Switch to **Lighter cross-links** to see weighting alone change the SDK result. Use **Color network by** to change the partition shown in the shared graph and the membership list below it.

| Network, cutoff 3   | Unit votes: groups / Q | Weighted votes: groups / Q | Strong-link components: groups / Q |
| ------------------- | ---------------------: | -------------------------: | ---------------------------------: |
| Single bridge       |              2 / 0.447 |                  2 / 0.447 |                          2 / 0.447 |
| Dense cross-links   |              1 / 0.000 |                  1 / 0.000 |                         2 / −0.029 |
| Lighter cross-links |              1 / 0.000 |                  2 / 0.167 |                          2 / 0.167 |
| One-way handoff     |              3 / 0.400 |                  3 / 0.400 |                          3 / 0.400 |

The dense case shows the trade-off. The finer partition cuts 20.25 of 38.25 total weight and scores lower for weighted modularity. It still answers the explicitly narrower strong-link question. With the same topology and weaker cross-links, weighting alone separates the two teams. The directed case contains a one-way handoff and an isolated service in the positive-weight projection. At cutoff 2 the handoff joins both teams in one weak component. A path back across that handoff does not exist.

## Scoring and repeatability

- Unit votes assign one vote per positive record. Weighted votes pass the recorded weight to `detectCommunities`. Both use its explicit undirected projection with seed 42. A replay requires the same ordered snapshot and weights. Memberships use the original typed node IDs. Display order and group representatives follow source node order. Group numbers and colors belong to the current partition.
- Strong-link components are an opt-in host comparison. Filter positive non-loop records by the minimum weight and call `createWeaklyConnectedComponents`. Every returned group is connected on those retained links. A single retained handoff can still join dense blocks.
- Score every partition on the same original positive non-loop records, including links below the cutoff. For each group use its internal weight divided by total weight minus the square of its share of weighted degree, then sum over groups. This is weighted undirected modularity at resolution 1. Parallel and reciprocal records each contribute their weight once. At zero total weight, the score is undefined. The metric follows the [weighted modularity definition](https://arxiv.org/abs/cond-mat/0407503).
- The connectivity audit counts groups with more than one weak component **inside that group's own positive links**. An isolated node is a connected singleton. A converged SDK result can still contain a disconnected group, as covered by the regression fixture. The directed source arrows and native list preserve the information needed to tell direction apart from weak membership.

## Work limits and decision

The recipe checks 256 nodes and 2,048 edge records before indexing. Each propagation run allows 24 sweeps and 16,384 arc visits. It returns the last completed partition with a visible partial-result status if it reaches a limit. Indexing and the common connectivity and modularity audit are linear in input size. Strong-link components perform a filter and a weak connected-component scan. The displayed local algorithm time includes method-specific preparation, excluding the common audit and drawing. These are bounded work counts and illustrative timings on small synthetic inputs.

Use the existing weighted API when investigating broad communities. Use the copyable cutoff recipe when the question specifies a minimum tie strength and requires weak connectivity. The cutoff controls link admission. For groups with more than a few links between them, [`optimizeModularity`](./analytics.md#show-groups-and-key-nodes) searches for the best modularity directly and has a `resolution` option. A directed community objective is not available.

Copy `community-comparison.tsx` from the Storybook example and render `<CommunityComparison />` in a React TypeScript application. It uses the public Analytics, Core, Engine and Renderer packages. The native selects, group membership list, original weighted links and result summaries provide the same evidence by keyboard.
