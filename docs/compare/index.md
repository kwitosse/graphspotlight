---
sidebar: false
---

# Compare graph visualization libraries

Start with one workflow and one representative dataset. Check whether a user
can find a dependency, read its direction, and keep their bearings when the
application loads new data.

| Evaluate                        | When it fits                                                                                                                                 |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| [Graphora](../getting-started/) | You want a Canvas dependency view with built-in layouts, selection, and explicit control over graph updates in TypeScript or React.          |
| [Sigma.js](./sigma.md)          | Your data already lives in Graphology, or you want a WebGL network renderer with application-managed positions and exploration.              |
| [Ogma](./ogma.md)               | You want embedded exploration with integrated layouts and transformations, and your team can use a commercial SDK and professional services. |
| [yFiles for HTML](./yfiles.md)  | Advanced automatic layout, diagram editing, or vendor engineering support is central to your product.                                        |

Graphora's library-owned code uses the MIT license. Preview packages are
versioned `0.0.0` and available as revision-matched tarballs through the
[preview installation path](../getting-started/isolated-consumers.md#install-a-supplied-preview-in-your-app).
Budget engineering time for data access, domain rules, accessibility,
application UI, and testing updates to the SDK.

Try the same service graph in the [Vanilla or React starter](../getting-started/).
The comparisons describe vendor capabilities from their documentation. The
installed Graphora starter checks cover compilation and browser behavior on
this revision. They do not measure comparative performance.
