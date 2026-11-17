# Scripts

- `artifact-check.mjs`: explicit `pnpm artifact:check` for isolated offline
  tarball adoption, fresh Node imports, CPU computation, declaration resolution
  and React server host markup. This does not publish or run a second release gate.

- `assemble-site.mjs`: assemble `dist/site` from the landing page, runnable
  examples, VitePress docs, generated TypeDoc reference, and legacy Markdown.
- `check-site.mjs`: check the complete artifact, or a supplied public site URL,
  including internal links, the docs route contract, local search, manifest
  previews, sources, legacy paths, deployment size limits, and revision.
- `check-api-docs.mjs`: regenerate API docs and check drift, preserving prior
  compressed bytes only when the decompressed data and wrapper are unchanged.

Run `pnpm docs:dev` while writing documentation. Run `pnpm site:build` for a
complete deployable build. See `../deploy/README.md` for VPS deployment, GitHub
setup and rollback.
