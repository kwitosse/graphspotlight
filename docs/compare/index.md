# Compare graph visualization libraries

Start with one workflow and a representative dataset. Check whether a user can
find a dependency, read its direction and keep their bearings after a data update.

## Commercial SDK comparisons

<div class="comparison-choices comparison-index">
<div class="comparison-choice">

### [GraphSpotlight vs. yFiles for HTML](./yfiles.md)

Compare dependency investigation, specialist diagram editing and deployment licensing.

</div>
<div class="comparison-choice">

### [GraphSpotlight vs. Ogma.js](./ogma.md)

Compare app-owned investigation views, WebGL exploration, grouping and distribution terms.

</div>
</div>

## Other graph SDKs

| Evaluate                              | When it fits                                                                                                             |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| [GraphSpotlight](../getting-started/) | Canvas dependency views with built-in layouts, selection and explicit control over graph updates in TypeScript or React. |
| [Sigma.js](./sigma.md)                | WebGL network rendering with Graphology or application-managed positions and exploration.                                |
| [Cytoscape.js](./cytoscape.md)        | Graph algorithms, headless analysis in Node.js, selector-based styles or an established extension ecosystem.             |
| [React Flow](./react-flow.md)         | Editing node-based flows in React, with ports, interactive React components inside nodes and an external layout library. |

GraphSpotlight’s library code is public under the MIT license. The complete
SDK is not yet available on npm. Matching packages are available through the
[preview installation path](../getting-started/isolated-consumers.md#install-a-supplied-preview-in-your-app).
Integration still requires engineering time for data access, domain rules,
accessibility, application UI and SDK upgrades.

The same service graph is available in the
[Vanilla and React starters](../getting-started/). The
[Graphology migration guide](../migrations/graphology.md) describes how to map an
existing graph. The vendor capabilities are based on public documentation.
The comparisons provide no cross-library benchmark.
