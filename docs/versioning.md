# Versions and API changes

Graphora is an unreleased development preview. All fourteen SDK packages use
`0.0.0`; a Git revision identifies a tested checkout. This policy prepares a
repeatable release, without promising that a registry release exists.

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

The planned first public candidate is `0.1.0-alpha.0`. Development manifests stay
at `0.0.0` until account rights and final release authorization are established.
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

The existing [unreleased notes](https://github.com/kwitosse/graph-tool-research/blob/main/graph-library/RELEASE_NOTES.md) (repository access required) cover the development preview.
A repeated prerelease cadence must first add fixed-family Changesets and generate
reviewed release notes from those changes, as required by ADR0030. This policy and
manifest check are not a replacement for that missing release infrastructure.
Changesets configuration and a publish workflow remain deferred to the confirmed
release path; this change creates neither credentials nor registry automation.

Before publication, the maintainer must inspect a clean-checkout build, complete
release and installed-consumer results, matching internal dependency versions,
licenses/notices and final artifacts. Actual npm ownership, approved publishing
permissions, trusted-publisher configuration and provenance on the **published**
artifact remain separate gates. No local archive, source commit or green CI can
prove the latter. See [releases](./releases.html) and
[project status](./project-status.html) for the current boundary.
