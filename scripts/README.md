# Scripts

- `package-metadata.mjs`: approved scoped MIT bytes and shared package metadata.
- `apply-package-metadata.mjs`: apply that policy to discovered packages while
  refusing a conflicting existing license; no registry calls or version bumps.
- `bundle-notices.mjs`: collect actually rendered Rollup modules and emit original
  upstream license/notice bytes plus identities/hashes beside main/worker output.
  Vite example and documentation builds use this plugin. The optional
  export IIFE retains its esbuild-input-derived notice mechanism.

- `artifact-check.mjs`: explicit `pnpm artifact:check` for isolated offline
  tarball adoption, fresh Node imports, CPU computation, declaration resolution
  and React server host markup. This does not publish or run a second release gate.
- `packed-consumer.mjs`: shared build, pack, version-validation and offline
  installation mechanism used by both artifact checks; discovers every package.
- `export-browser-check.mjs`: explicit `pnpm export:check` executes the installed
  optional export package with externally supplied Chromium. It reopens PNG/SVG,
  parses PDF with an independent parser, and checks API/CLI, cancellation,
  network denial and owned-browser cleanup. An optional output-directory argument
  retains generated files and a hash manifest. This is not a performance test.

- `capture-readme-explorer.mjs`: capture the npm explorer at the top of the README
  in both color schemes and two sizes. Its header has the command.
- `capture-readme-graphs.mjs`: render the README pictures of the
  [two links](readme-waterpipe.ts) and the [route comparison](readme-depot.ts),
  the logo fallback and the social card. `--waterpipe`, `--depot` and `--social`
  select one of them.
- `capture-showcase.mjs` and `capture-gallery-previews.mjs`: take the pictures of
  Home and the gallery. See the [gallery README](../examples/gallery/README.md).

- `doc-examples.mjs`: `pnpm docs:examples:check` type-checks the code in our
  Markdown files against the built packages, and checks that commands and package
  names exist. `--installed <app>` uses packages from npm instead. Names that
  snippets expect from the reader's app are in `doc-examples/context.mjs`.
  `tests/doc-examples.test.ts` runs the same check.

- `doc-examples.mjs`: `pnpm docs:examples:check` type-checks the code in our
  Markdown files against the built packages, and checks that commands and package
  names exist. `--installed <app>` uses packages from npm instead. Names that
  snippets expect from the reader's app are in `doc-examples/context.mjs`.
  `tests/doc-examples.test.ts` runs the same check.

- `assemble-site.mjs`: assemble `dist/site` from the landing page, runnable
  examples, VitePress docs, generated TypeDoc reference, the
  [blog](../blog/README.md) and legacy Markdown.
- `check-site.mjs`: check the complete artifact, or a supplied public site URL,
  including internal links, the docs route contract, local search, manifest
  previews, sources, legacy paths, deployment size limits, and revision.
- `check-api-docs.mjs`: regenerate API docs and check drift, preserving prior
  compressed bytes only when the decompressed data and wrapper are unchanged.

Run `pnpm docs:dev` while writing documentation. Run `pnpm site:build` for a
complete local artifact. See the [release policy](../docs/releases.md) and
[launch checklist](../docs/launch-checklist.md) for distribution decisions.
