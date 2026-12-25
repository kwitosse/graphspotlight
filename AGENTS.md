# GraphSpotlight contributor guide

GraphSpotlight is a TypeScript library for drawing and interacting with node-link
graphs. It does not own the application's data, detail panels, or business logic.

- Using the installed SDK? Start at [the agent quickstart](docs/getting-started/agent-start.md).
- New to this checkout? See [local setup](README.md#develop-locally).
- Reviewing a cross-package change? Read [SDK boundaries and compatibility](docs/concepts/sdk-boundaries.md).
- Changing the SDK? Start at the owning package's `package.json` exports,
  `src/index.ts` and the matching files under `tests/`. Core, engine, renderer, layouts and interactions
  are framework-independent. React and Vue are binding layers.
- Keep published imports, saved-view version and wire IDs stable. Do not rename
  persisted storage keys, schema identities or codec identifiers as cosmetic work.
- Add regression tests through public entry points where possible. Run
  `pnpm build`, `pnpm typecheck`, `pnpm test`, `pnpm lint` and `pnpm format`.
  After a public export changes, run `pnpm api:update` and commit `api/`.
  Regenerate API docs with `pnpm docs:api` after public API or package README edits.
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
| Edge details and Waterpipe  | [Canvas visuals](docs/concepts/custom-canvas-visuals.md#waterpipe-edges) and [React entry point](packages/react/src/index.ts) | `pnpm test tests/react-wrapper.test.ts tests/custom-visuals.test.ts`                                                    |
| Blank graph or invalid edge | [Runtime diagnostics](docs/concepts/runtime-diagnostics.md) and [core entry point](packages/core/src/index.ts)                | Reproduce with the public graph validator or a browser, then verify the fixture after repairing the input or host size. |

Start with the narrow check for your task and record the command and result. For a dependency-only reproduction, use the installed package declarations and the app’s own typecheck and production build.

For interrupted work, use [the handoff and revalidation guide](docs/getting-started/agent-handoff.md).
