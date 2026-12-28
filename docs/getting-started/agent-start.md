---
title: Use GraphSpotlight With an AI Assistant
description: Point Claude, Cursor, Copilot or another coding assistant at the current GraphSpotlight API so it writes code that works.
---

# Use GraphSpotlight with an AI assistant

Claude, Cursor, Copilot and similar assistants write better code when they can
read the current API. GraphSpotlight is young, so a model that relies on memory
invents component names and props.

## Install the skill

A skill is a folder that an assistant reads by itself when a task fits. This one tells
it which packages to install, how to find the guide of the installed version, and how
to check the result. Run this in your project:

```sh
npx skills add kwitosse/graphspotlight
```

The [skills command](https://www.npmjs.com/package/skills) comes from Vercel and knows
Claude Code, Cursor, Codex and many others. You can also copy the folder
`skills/graphspotlight` of our repository into the skills folder of your assistant, for
example `.claude/skills/` for Claude Code.

## Start with a new app

This makes a small app with a working graph, and an `AGENTS.md` that points your
assistant to the guide:

```sh
npm create graphspotlight@latest my-graph -- --template react
```

The other templates are `vue`, `svelte`, `angular` and `typescript`.

## Give the assistant the guide

Without the skill, point the assistant to the guide yourself.

One file holds the rules, a complete starter and copyable recipes. Use the
way that fits your assistant:

- **It can read your project:** `@graphspotlight/react`, `vue`, `svelte`,
  `angular` and `engine` each contain the guide for that framework and the
  installed version as `GUIDE.md`. Add this line to the instructions file of your project, for
  example `AGENTS.md`, `CLAUDE.md` or a Cursor rule:

  ```md
  Before you write GraphSpotlight code, read
  node_modules/@graphspotlight/react/GUIDE.md.
  ```

- **It can only open links or read pasted text:** use
  [llms-full.txt](https://graphspotlight.dev/llms-full.txt). It covers all
  frameworks, for the version on this website.
- **It looks up documentation by itself:**
  [llms.txt](https://graphspotlight.dev/llms.txt) is the short index.

The rest of this page is for an assistant that adds GraphSpotlight to an
existing React app. No MCP server is needed.

## Install the npm alpha

Follow the [React npm instructions](isolated-consumers.md#run-the-starter-in-a-new-project)
and retain your app's React dependencies. Review the installed
`@graphspotlight/react` README and resolve public imports through each package's
`exports` and its type declarations. Use the example and docs for the installed
release. The [offline handoff](#hand-off-an-offline-preview) describes installing
private preview tarballs.

## Prove one view before migrating more

1. Use the [React starter files](react.md) from the source checkout, or use the
   supplied archive for an offline preview. Keep the existing renderer on a
   separate route or behind a local flag.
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

Install all six matching SDK tarballs from one commit and verify their
checksums. Use the [private-preview instructions](preview-tarballs.md#install-a-supplied-preview-in-your-app)
and preserve your project's existing React dependencies.

Alongside the tarballs, source revision and checksums, provide this guide, the
[install guide](isolated-consumers.md), the standalone
[React offline preview guide v1](agent-react-offline-v1.md), and the React starter
source archive from the matching build. Keep the offline guide as
`agent-react-offline-v1.md` beside this page. Name the archive `react-source.tar`.
Extract it from the receiving app root with `tar -xf react-source.tar`. It
contains `examples/react/quick-start/` and `examples/shared/quick-start.ts`;
keep the paths until you have run the starter and adapted its imports.
Use the supplied archive for your package revision. Other guide links assume a
matching copy of the full docs and are optional offline. Use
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
