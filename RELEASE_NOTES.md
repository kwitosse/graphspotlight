# Graphora development preview

Status: unreleased, updated November 18, 2026. Manifests remain at `0.0.0`;
no stable API or public registry release is claimed.
See [project status](docs/project-status.md) and [release policy](docs/releases.md).

## Current workspace

- Framework-independent source store/engine, atomic batches/collections,
  reconciliation and explicitly requested neighbor loading.
- Source-preserving filters/groups/collapse, virtual relationships and independent
  business-key edge summaries with original provenance.
- Canvas drawing/picking, shared routes/markers, measured bodies, custom visuals,
  bounded label placement, optional HTML/layers and minimap.
- Manual CPU/Worker layouts, fixed/incremental and constrained geometry workflows,
  analytics, animations and opt-in persistent force simulation.
- Shared pointer policy, group drag, bounded rectangle/polygon node/endpoint-edge
  selection, keyboard/touch helpers and hard viewport navigation constraints.
- Saved views/navigation history, accessible exploration helpers and scalar
  default-off diagnostics.
- Thin React bindings, controlled selection, source selectors and scoped extensions.
- JSON/CSV/TSV, bounded GraphML/static GEXF, explicit Graphology capture/pull and
  independently editable consumer payloads.
- Browser image/SVG export and packaged Node/Chromium PNG/SVG/single-page PDF jobs.
- Pure geographic anchor diagnostics and an optional flat MapLibre 6.19.0
  presentation/controller, with explicit projection/picking, scoped lifecycle
  and unsupported states; broader geographic workflows remain separate.
- Compiled application-owned custom-layout recipes with measured bodies/pins,
  synchronous/asynchronous examples and actual installed-consumer evidence.

Examples demonstrate supported compositions rather than a general application
SDK. The [guides](docs/examples/index.md) distinguish library contracts from
application-owned UI, data/transport and provider configuration.

## Distribution and verification

MIT applies to the library-owned implementation; third-party licenses/notices
remain separate. npm identity/scope ownership and final publication are not
verified. The repository remains private and the site is a repository-build
preview. Local adoption checks use real tarballs and an isolated offline consumer.

Run `pnpm release:check` for the common validation/site/archive gate.
Use `pnpm artifact:check` for installed Node/CPU/SSR/declaration evidence and
`pnpm export:check` for actual browser-backed file outputs. Hosted main deployment
also verifies the activated public revision. Feature-specific proofs and exact
measured revisions are retained in the documentation/evidence archives.

Physical device/screen-reader coverage, native SVG resource retention, scenario
variance and broader GPU/performance acceptance remain open. Browser automation,
a small synthetic fixture or a successful export does not close those gates.
