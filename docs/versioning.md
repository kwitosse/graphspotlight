# Versions and API changes

How GraphSpotlight package versions advance and how changes are announced. Read
this before you upgrade or prepare a release.

GraphSpotlight is in public alpha on npm. Source checkouts use `0.0.0` for all SDK
packages; a Git revision identifies a tested checkout. This policy covers how the
published alpha versions advance.

## One package family

Every package under `packages/` belongs to the fixed-version family, including
optional adapters, minimap and browser export. A release updates every member to
the same version, even when only one package changes. Internal dependencies,
optional dependencies and peers follow `workspace:*` in source; packing must
resolve them to the released family version. External peer ranges retain their
own compatibility contracts.

Run `pnpm release:policy:check` to check actual manifests for version equality,
missing family members and independently pinned internal dependencies. The common
release gate includes this check. The installed-artifact check separately checks
packed dependency ranges **before** offline overrides, which could otherwise hide
an incompatible dependency. Neither check publishes packages.

The first public version is `0.1.0-alpha.0`. Development manifests stay
at `0.0.0`; the [release rehearsal](./releases.html#prepare-a-prerelease-candidate)
assigns the next version in a temporary worktree.
Never overwrite an existing registry version; a site deployment does not assign
an npm version. Record the full source revision and artifact hashes for each
candidate.

## Classify changes before preparing a release

For this project, while the family is below `1.0.0`:

| Change                                                                                                 | Version policy                                                                        | Required consumer information                                                            |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Compatible bug fix                                                                                     | Patch; advance the prerelease identifier for another candidate on the same alpha line | Concrete faulty input and corrected result; mention behavior consumers may observe       |
| Additive API or optional capability                                                                    | Minor                                                                                 | New export/option, opt-in behavior and environment requirements                          |
| Removed/renamed export, narrowed accepted input, changed default, result, event or serialized contract | Minor with an explicit **Breaking** section                                           | Before/after code, affected packages, failure/rollback behavior and executable migration |

Classify a purported bug fix by its actual compatibility effect. A change that
breaks an application contract needs the breaking-change treatment even when the
maintainer considers the previous behavior incorrect. Prerelease status is not a
reason to omit that notice. For an already selected next minor alpha line,
subsequent candidate builds advance its alpha identifier and retain all change
notices; do not silently introduce a second incompatible contract under the same
published version.

Before adopting `1.0.0`, review the public exports and stable commitments. After
that decision, incompatible public changes require a major family version;
compatible additions use minor and fixes use patch. No `1.0` stability promise
is made by the present preview.

## Before version 1.0

Version 1.0 has no date. This is what is still open today:

- **API:** remove the exports that are marked `@deprecated`, then review every
  public export of the six main packages. The [stability labels](#stability-labels-and-api-snapshots)
  show which packages stay experimental.
- **Accessibility:** test with real screen readers and touch devices, and close or
  accept the [known gaps](./concepts/wcag.md).
- **Browsers:** test Safari itself, and the oldest versions of Firefox and Safari in
  the [browser table](./guides/company-questions.md#browsers).
- **Graphics hardware:** measure the WebGL renderer on more devices.
- **Fixes for older versions:** decide how long a version gets fixes after the next
  one is out. Until then, only the newest version gets them.

## Stability labels and API snapshots

| Label           | Where                                                      | What it means                                                                                 |
| --------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| No label        | The six core and the optional packages                     | Follows the version policy above. The core packages are the candidates for a stable API       |
| `@experimental` | Every export of an experimental package                    | Can change in any release. Changes are still announced in the release notes                   |
| `@internal`     | `/internal` entry points, single exports and class members | Only for other GraphSpotlight packages. Can change in any release, so do not use it in an app |

Editors and the [API reference](./api/README.md) show the labels, and the README
of each package names its level.

The files in `api/` record every public export of every entry point with its
signature and label. `pnpm api:check` compares them with the built packages. It
runs on every pull request and fails when an export was added, removed or
changed. `pnpm api:update` records an intended change. Then use the table above
to decide whether it is breaking, and add a changeset.

## Deprecation and saved data

Prefer an additive replacement before removing a public API. Mark the retained
old API with `@deprecated` and a link to its replacement and migration; document why,
which version introduces it and the intended removal line. For a future stable
API, retain that compatibility path through the current major line unless a
separately documented urgent security correction requires otherwise. Preview
removals still need explicit notice and migration, rather than an invented stable
support window.

Do not mark an API deprecated merely because a newer convenience exists.
[Single mutations to atomic batches](./migrations/atomic-batches.html) is a real
additive migration: individual mutation methods remain supported. Its executable
recipe checks event and failure semantics, not just renamed imports.

Persisted schema versions are distinct from package versions. Preserve accepted
schema readers or supply explicit transformations with invalid-input tests;
never reinterpret a saved value silently. Runtime functions, application data
transport and arbitrary callbacks are not made serializable by a release bump.

## Release notes and the remaining release gate

Each candidate's user-facing notes identify its exact revision and package
version, additions, fixes, breaking changes, migrations, environment/CSP changes,
known limitations and verification scope. Use observable triggers and results;
a list of internal commit subjects is insufficient. Link recipes and identify
which checks ran against actual installed artifacts. Historical proofs keep
their original revisions.

The [release notes](./changelog.html) cover the published alpha and unreleased changes.
Fixed-family [Changesets](https://github.com/changesets/changesets) now record
every user-visible change: run `pnpm changeset`, select the affected packages and
describe the change from the consumer's perspective. The configuration fixes all
`@graphspotlight/*` packages to one version, and the repository stays in prerelease
mode with the `alpha` tag, so a version run produces `0.1.0-alpha.N` and never a
stable version. Changeset summaries become the per-package changelogs and the
release-notes draft.

`pnpm release:candidate` rehearses the next candidate without touching the
checkout: it versions the committed revision in a temporary Git worktree, runs
the installed-consumer artifact check against the candidate version, packs all
the family tarballs and verifies that each one carries the exact family version
and pins internal dependencies to it. It writes `candidate.json` (revision,
dist-tag, publish order, tarball hashes), `SHA256SUMS`, `CONTENT-SHA256` and
`RELEASE_NOTES.draft.md` to `dist/release-candidate/`. Two runs on the same
revision produce identical `CONTENT-SHA256` digests; archive bytes can differ
because `pnpm pack` does not keep dependency key order stable. The script never
publishes, tags or pushes.

Before publication, the maintainer must inspect a clean-checkout build, complete
release and installed-consumer results, matching internal dependency versions,
licenses/notices and final artifacts. Actual npm ownership, approved publishing
permissions, trusted-publisher configuration and provenance on the **published**
artifact remain separate gates. No local archive, source commit or green CI can
prove the latter. See [releases](./releases.html) and
[project status](./project-status.html) for the current boundary.
