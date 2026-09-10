# Scripts

- `assemble-site.mjs`: assemble `dist/site` from built examples and existing docs.
- `check-site.mjs`: check the complete artifact, or a supplied public site URL,
  including manifest previews, assets, sources, documentation and revision.
- `check-api-docs.mjs`: regenerate API docs and check drift, preserving prior
  compressed bytes only when the decompressed data and wrapper are unchanged.

Run `pnpm site:build` for a complete deployable build. See `../deploy/README.md`
for VPS deployment, GitHub setup and rollback.
