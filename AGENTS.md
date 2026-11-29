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
  Regenerate API docs with `pnpm docs:api` after public API or package README edits.
- Use a separate packed consumer to prove an install works without workspace
  aliases. Do not publish packages or deploy documentation from this repository
  without an explicit release decision.
- Keep the MIT copyright notice and third-party licenses in derived artifacts.
