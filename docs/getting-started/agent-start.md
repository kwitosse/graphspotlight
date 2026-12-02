# Use GraphSpotlight in an existing React app

Start here if you are adding GraphSpotlight to an app and have only the installed
packages, not the GraphSpotlight source checkout. No MCP server is needed.

## Match the packages to the instructions

- Ask for the preview tarballs, their hashes and the full source commit
  (`revision.txt` for workspace previews or `revision` in an alpha candidate's
  `candidate.json`). A shared preview version does not identify the contents.
  Verify the supplied hashes before installing.
- Use [the preview install instructions](isolated-consumers.md#install-a-supplied-preview-in-your-app).
  Install the React package and its five matching GraphSpotlight tarballs together.
  Keep your existing React dependencies. Do not substitute a registry package
  or mix previews from different commits.
- Use the docs and source example built from that commit. If only the packages
  are accessible, open the installed `@graphspotlight/react` README, then resolve
  public entry points through each package's `package.json` and `exports`.
  Follow those entry points to the type declarations. Do not deep-import
  `dist/` files or use GraphSpotlight's internal workspace aliases.

## Prove one view before migrating more

1. Start from the supplied React source archive, or the [React starter page](react.md)
   if using a matching assembled docs build. Keep the existing renderer on a separate route or
   behind a local flag.
2. Map one representative result to nodes and edges with stable IDs. Keep
   querying, permissions, and the detail panel in the host app. Give the
   GraphSpotlight container a nonzero width and height. Use the app's ID mapping
   when connecting selection to the panel; do not identify records by labels.
3. Open the view, select a real node or edge, and check that the correct
   detail opens. Add or filter data, and check that selection and camera
   behave as intended. For retained positions and camera, see
   [data updates in React](react-payments.md#data-that-changes-during-rendering).
   When working offline, use the installed React declarations: `GraphRef`
   provides `getSelection()` and `getViewport()` for before/after assertions.
4. Run the host app's typecheck, production build, and a browser smoke test.
   Confirm no console or Worker loading errors if using a Worker layout.
   Report the commands and what was not verified.

The standalone starter's acceptance is **select Gateway → Orders, add
Payments, and verify that the selected relationship stays the same**.
For styling, use the [Waterpipe recipe](../concepts/custom-canvas-visuals.md#waterpipe-edges).
For migration boundaries, see [GraphSpotlight and React Flow](../compare/react-flow.md).

## Hand off an offline preview

Alongside the tarballs, source revision and checksums, provide this guide, the
[install guide](isolated-consumers.md), the standalone
[React offline preview guide v1](agent-react-offline-v1.md), and the React starter
source archive from the matching build. Keep the offline guide as
`agent-react-offline-v1.md` beside this page. Name the archive `react-source.tar`.
Extract it from the receiving app root with `tar -xf react-source.tar`. It
contains `examples/react/quick-start/` and `examples/shared/quick-start.ts`;
keep the paths until you have run the starter and adapted its imports.
The [React starter page](react.md) in the assembled site links the archive
for that build. Use the archive for your package revision. Other guide
links assume a matching copy of the full docs and are optional offline. Use
approved test data only. For work that spans sessions, also copy the
[handoff and revalidation guide](agent-handoff.md) beside this page. No SDK
checkout is required in the receiving app.

In the host app's `AGENTS.md`, point to the local guide and the smoke test,
not to a moving hosted URL. For example, if you copied the guide to
`docs/graphspotlight/START-HERE.md`:

```md
For GraphSpotlight work, read docs/graphspotlight/START-HERE.md and
docs/graphspotlight/agent-react-offline-v1.md. Match the SDK against the supplied
revision.txt, use public package imports, and verify a real node or edge
selection in the browser before replacing the existing view.
For interrupted work, use docs/graphspotlight/agent-handoff.md.
```

For TypeScript without React, use [the Vanilla guide](./vanilla.md).
