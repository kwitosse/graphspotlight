# Compare graph visualization libraries

Start with one workflow and one representative dataset. Check whether a user
can find a dependency, read its direction, and keep their bearings when the
application loads new data.

| Evaluate                              | When it fits                                                                                                                          |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| [GraphSpotlight](../getting-started/) | You want a Canvas dependency view with built-in layouts, selection, and explicit control over graph updates in TypeScript or React.   |
| [Sigma.js](./sigma.md)                | Your data already lives in Graphology, or you want a WebGL network renderer with application-managed positions and exploration.       |
| [Cytoscape.js](./cytoscape.md)        | You need many graph algorithms, headless analysis in Node.js, selector-based styles or an established extension ecosystem.            |
| [React Flow](./react-flow.md)         | Users build and edit node-based flows in React, with ports, interactive React components inside nodes and an external layout library. |
| [Ogma](./ogma.md)                     | You want embedded exploration with integrated layouts and transformations, and your team can use a commercial SDK.                    |
| [yFiles for HTML](./yfiles.md)        | Advanced automatic layout, diagram editing, or vendor engineering support is central to your product.                                 |

GraphSpotlight’s library code is public under the MIT license. The SDK packages are not yet on npm. Use matching packages from the
[preview installation path](../getting-started/isolated-consumers.md#install-a-supplied-preview-in-your-app).
Budget engineering time for data access, domain rules, accessibility,
application UI, and testing updates to the SDK.

Try the same service graph in the [Vanilla or React starter](../getting-started/).
The comparisons describe vendor capabilities from their documentation. These are workflow comparisons based on documentation, without a cross-library benchmark.

Moving an existing Graphology graph? The
[Graphology migration guide](../migrations/graphology.md) shows what carries
over and what your app maps itself.
