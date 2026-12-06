# GraphSpotlight development preview

Status: unreleased, updated November 29, 2026. Manifests remain at `0.0.0`;
no stable API or public registry release is claimed.
See [project status](docs/project-status.md) and [release policy](docs/releases.md).

## Getting started and exploring dependencies

- Build the same service graph in [Vanilla](docs/getting-started/vanilla.md) or
  [React](docs/getting-started/react.md). Each guide has an interactive preview
  and a source archive you can download to use with matching preview tarballs.
  Select a dependency, then add Payments and see the selection persist.
- Continue with the Payments exercise in [Vanilla lesson 2](docs/getting-started/vanilla-payments.md)
  or [React lesson 2](docs/getting-started/react-payments.md) to map business
  records into a graph and handle input validation.
- In the [Dependency Explorer](docs/guides/dependency-explorer.md), trace
  Orders → Payments in the commerce sample or inspect declared dependencies in
  the GraphSpotlight workspace dataset.
- Use the [comparison guides](docs/compare/index.md) to evaluate GraphSpotlight,
  Sigma.js, Ogma, and yFiles for HTML for a dependency-view workflow.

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
- SVG hosts can opt in with `includeLabelPlacementBudget: true` to report
  the time or work limit and count of labels omitted by the final placement
  pass. Default exports retain their existing result keys and SVG output. The
  obstacle routing example displays the optional report next to the download.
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
`pnpm export:check` for actual browser-backed file outputs. The standalone
verification workflow and local preview are not a public deployment.

The [SDK boundaries and compatibility notes](docs/concepts/sdk-boundaries.md)
cover app ownership, durable view and package contracts, zoom-to-fit and sizing
regressions, and the limits of optional renderers. Historical native lifecycle
verification is not a new current-main resource measurement.
Decoder-memory plateau, sustained mixed workloads, physical device/screen-reader
coverage, scenario variance and broader GPU/performance acceptance remain open.
Browser automation, a small synthetic fixture or a successful export does not
close those gates.

## Compatibility preparation (unreleased)

All SDK packages retain `0.0.0`. The release gate now rejects a partial family
version bump or an independently pinned internal workspace dependency. This does
not create a public release or change package APIs.

Consumers importing nodes and edges in loops can opt into an
[atomic-batch migration](docs/migrations/atomic-batches.md): a failed endpoint no
longer leaves preceding nodes committed. Successful data remain equivalent,
while notifications change from one per operation to one per batch. Existing
individual methods remain supported. An isolated installed-tarball check runs
both patterns and verifies rollback and event/version differences.

[Version policy](docs/versioning.md) records breaking-change notices, deprecation
and saved-schema expectations. Fixed-family Changesets (prerelease tag `alpha`)
now collect user-facing changes, and `pnpm release:candidate` rehearses the
planned `0.1.0-alpha.0` from a clean worktree with an installed-consumer check
and hashed tarballs. Manifests stay at `0.0.0`; published-artifact provenance and
npm rights remain release gates, and nothing is published.
