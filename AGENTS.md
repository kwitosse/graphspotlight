# GraphSpotlight contributor guide

GraphSpotlight is a TypeScript library for drawing and interacting with node-link
graphs. It does not own the application's data, detail panels, or business logic.

## What we are building

The goal is the best graph library there is, free or paid: people understand
their graph at first sight, and developers get there with little code. Hold every
change to these principles.

1. **The picture is the product.** Every graph should be easy to read. Look at the
   rendered result, not only at passing tests.
2. **Great without configuration.** Improve the default before adding an option.
   Someone who passes only nodes and edges should get a good result.
3. **Keep people oriented.** A small change to the data causes a small change in
   the picture. Never lose someone's view, selection or arrangement unasked.
4. **Fast at every size.** Keep the page responsive while work is running. Nobody
   pays in download size or speed for features they don't use.
5. **Usable by everyone.** Mouse, touch, keyboard and screen reader all count, in
   light and dark, from the first version of a feature.
6. **Simple to use, hard to misuse.** Prefer one clear way with the same names in
   every framework. An error says what is wrong and how to fix it.
7. **Solve the general case.** Improve results for many real graphs, never for one
   demo or benchmark. Fix causes, not symptoms.
8. **Prove it.** Measure before and after, and say plainly what got worse or was
   not tested.

When two principles conflict, correct data comes first, then a readable picture,
then calm updates, then speed. More features come last.

## Work in this repository

- Using the installed SDK? Start at [the agent quickstart](docs/getting-started/agent-start.md).
- New to this checkout? See [local setup](README.md#develop-locally).
- Reviewing a cross-package change? Read [SDK boundaries and compatibility](docs/concepts/sdk-boundaries.md).
- Changing the SDK? Start at the owning package's `package.json` exports,
  `src/index.ts` and the matching files under `tests/`. Core, engine, renderer, layouts and interactions
  are framework-independent. React and Vue are binding layers.
- Keep published imports, saved-view version and wire IDs stable. Do not rename
  persisted storage keys, schema identities or codec identifiers as cosmetic work.
- Before you open a pull request, run `pnpm check`. It builds the packages, runs
  every local check and names the command that updates an outdated file. While
  you work, run only the checks your change affects.
- Add regression tests through public entry points where possible. After a public export changes, run `pnpm api:update` and commit `api/`.
  Regenerate API docs with `pnpm docs:api` after public API or package README edits.
- Use `pnpm build`, not `tsc -b` alone: the Angular and Svelte packages have
  their own compilers, and `tsc -b` breaks their tests until the next build.
- After changes to packages or docs, also run `pnpm docs:agents`,
  `node scripts/workspace-dependency-dataset.mjs` and
  `node examples/vanilla/documentation-references/scripts/dataset.mjs`, then
  `pnpm format:write`. `pnpm docs:build` and `pnpm docs:api:check` need a
  committed tree.
- `packages/*/GUIDE.md` and `skills/` are generated. Edit `scripts/agent-docs/` and
  `docs/guides/common-tasks.md` instead.
- A new public export needs evidence in Storybook. After `pnpm build`,
  `node scripts/storybook-generate.mjs` prints how many exports lack it.
- For a new or changed public capability, option, event or interaction, update
  its executable Storybook variation, coverage mapping, copyable example and
  regression test. Keep existing story IDs addressable. Run
  `pnpm storybook:coverage` against the assembled site.
- After changing code in a Markdown file or a public type, run `pnpm build` and
  `pnpm docs:examples:check`.
- Use a separate packed consumer to prove an install works without workspace
  aliases. Do not publish packages or deploy documentation from this repository
  without an explicit release decision.
- Keep the MIT copyright notice and third-party licenses in derived artifacts.

## Find the shortest public check

| Task                        | Start                                                                                                                         | Check                                                                                                                   |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| First Canvas graph          | [React starter](docs/getting-started/react.md)                                                                                | `pnpm consumer:first-graph:check`                                                                                       |
| Quickstart of a framework   | [Starters](examples/starters) and the pages in `docs/getting-started`                                                         | `node scripts/first-own-graph.mjs vue` follows the page in a new app                                                    |
| Edge details and Waterpipe  | [Canvas visuals](docs/concepts/custom-canvas-visuals.md#waterpipe-edges) and [React entry point](packages/react/src/index.ts) | `pnpm test tests/react-wrapper.test.ts tests/custom-visuals.test.ts`                                                    |
| React cards and groups      | [Cards](packages/react/src/node-content.ts) and [groups](packages/react/src/structure.ts)                                     | `pnpm test tests/react-node-cards.test.ts`                                                                              |
| Guide for coding assistants | [Generator](scripts/agent-docs.mjs)                                                                                           | `pnpm docs:agents && pnpm test tests/agent-docs.test.ts`                                                                |
| Blank graph or invalid edge | [Runtime diagnostics](docs/concepts/runtime-diagnostics.md) and [core entry point](packages/core/src/index.ts)                | Reproduce with the public graph validator or a browser, then verify the fixture after repairing the input or host size. |

Start with the narrow check for your task and record the command and result. For a dependency-only reproduction, use the installed package declarations and the app’s own typecheck and production build.

For interrupted work, use [the handoff and revalidation guide](docs/getting-started/agent-handoff.md).
