---
sidebar: false
---

# Compare graph visualization libraries

Start with one workflow and one representative dataset. Check whether a user
can find a dependency, read its direction, and keep their bearings when the
application loads new data.

| Evaluate                              | When it fits                                                                                                                                 |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| [GraphSpotlight](../getting-started/) | You want a Canvas dependency view with built-in layouts, selection, and explicit control over graph updates in TypeScript or React.          |
| [Sigma.js](./sigma.md)                | Your data already lives in Graphology, or you want a WebGL network renderer with application-managed positions and exploration.              |
| [Cytoscape.js](./cytoscape.md)        | You need many graph algorithms, headless analysis in Node.js, selector-based styles or an established extension ecosystem.                   |
| [React Flow](./react-flow.md)         | Users build and edit node-based flows in React, with ports, interactive React components inside nodes and an external layout library.        |
| [Ogma](./ogma.md)                     | You want embedded exploration with integrated layouts and transformations, and your team can use a commercial SDK and professional services. |
| [yFiles for HTML](./yfiles.md)        | Advanced automatic layout, diagram editing, or vendor engineering support is central to your product.                                        |

GraphSpotlight's library-owned code uses the MIT license. Preview packages are
versioned `0.0.0` and available as revision-matched tarballs through the
[preview installation path](../getting-started/isolated-consumers.md#install-a-supplied-preview-in-your-app).
Budget engineering time for data access, domain rules, accessibility,
application UI, and testing updates to the SDK.

Try the same service graph in the [Vanilla or React starter](../getting-started/).
The comparisons describe vendor capabilities from their documentation. The
installed GraphSpotlight starter checks cover compilation and browser behavior on
this revision. They do not measure comparative performance.

Moving an existing Graphology graph? The
[Graphology migration guide](../migrations/graphology.md) shows what carries
over and what your app maps itself.

## Checked versions

Pages are reviewed against the vendor documentation and the latest release
listed on the date below. Each page says what was run and what was only read.

| Library         | Checked version        | Checked on        | Source                                                                                   |
| --------------- | ---------------------- | ----------------- | ---------------------------------------------------------------------------------------- |
| Sigma.js        | 4.0.6 (handoff run)    | November 27, 2026 | [npm](https://www.npmjs.com/package/sigma) · [docs](https://www.sigmajs.org/)            |
| Graphology      | 0.26.0                 | November 27, 2026 | [npm](https://www.npmjs.com/package/graphology) · [docs](https://graphology.github.io/)  |
| Cytoscape.js    | 3.35.0                 | November 27, 2026 | [npm](https://www.npmjs.com/package/cytoscape) · [docs](https://js.cytoscape.org/)       |
| React Flow      | `@xyflow/react` 13.0.3 | November 27, 2026 | [npm](https://www.npmjs.com/package/@xyflow/react) · [docs](https://reactflow.dev/learn) |
| Ogma            | 6.1.1                  | November 27, 2026 | [docs](https://doc.linkurious.com/ogma/latest/)                                          |
| yFiles for HTML | 3.1.0.4                | November 27, 2026 | [changelog](https://www.yfiles.com/the-yfiles-sdk/web/yfiles-for-html/changelog)         |
