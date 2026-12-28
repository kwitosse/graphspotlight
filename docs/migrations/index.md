---
title: Move From Another Graph Library
description: Guides for moving a graph from React Flow, Cytoscape.js, Sigma.js, vis-network, react-force-graph, yFiles, GoJS or Graphology, with concept maps, data conversion and when to stay.
---

# Move from another library

Each guide maps the concepts you know, converts your data and shows the same
small service map before and after. It also says when to stay where you are.

| You use                                     | You will notice most                                                                                   |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| [React Flow](./react-flow.md)               | Layout is built in. Nodes are drawn on a Canvas and are no longer React components.                    |
| [Cytoscape.js](./cytoscape.md)              | Style rules are functions instead of selectors. You can keep Cytoscape.js without a view for analysis. |
| [Sigma.js](./sigma.md)                      | Layouts, selection and filters are built in. A Canvas instead of the graphics card.                    |
| [vis-network](./vis-network.md)             | The graph stands still after the layout. You can keep your `DataSet`.                                  |
| [react-force-graph](./react-force-graph.md) | Names are drawn and new data does not move known nodes. No VR or AR.                                   |
| [yFiles for HTML](./yfiles.md)              | No license fee, but fewer layouts and routing rules. Editing is experimental.                          |
| [GoJS](./gojs.md)                           | Style rules instead of templates. Groups are frames, not nodes.                                        |
| [Graphology](./graphology.md)               | An adapter package copies the graph in and out.                                                        |

## Before you start

GraphSpotlight is a public alpha, and its API can change between releases. Pin
the exact version. If your current library does the job, a rewrite rarely pays
off. Moving makes sense when you need something it does not offer.

A low-risk order:

1. Convert your data with the function from the guide and draw it next to the
   existing view.
2. Move colors and labels, then selection and your detail panel.
3. Move data updates last, and check that known nodes stay in place.
4. Remove the old library when nothing imports it.

The examples are in
[`examples/migrations`](https://github.com/kwitosse/graphspotlight/tree/main/examples/migrations).
They run against the real libraries and are tested in Chromium. yFiles and GoJS
need a license, so for these two only the GraphSpotlight side is run. Still choosing?
[Compare the libraries](../compare/) first.
