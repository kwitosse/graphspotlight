# Examples

Graphora examples are runnable product checks, not marketing pages. They show
how the public packages are imported, how browser integration behaves, and
which feature tags each example covers.

Run from `graph-library/`:

```bash
pnpm examples:build
```

## Gallery

The gallery is a lightweight runbook for the current examples:

```bash
pnpm examples:build:gallery
```

It reads `examples/manifest.json`, groups examples by section, and links to
built preview output, source files, and package scripts. Build all examples
before using the preview links so paths under `dist/examples/` exist.

## Manifest

- `examples/manifest.json` is the cross-section manifest for humans, scripts,
  gallery rendering, and future docs/browser QA.
- `examples/vanilla/manifest.json` remains the local vanilla section manifest.
- Keep IDs, titles, sections, feature tags, and paths aligned between the two
  manifests until React and performance sections are added.

Storybook remains deferred until the React component surface or visual
component fixtures justify it.
