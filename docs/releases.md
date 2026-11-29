# Releases

GraphSpotlight remains a development preview at `0.0.0`. The source repository is
private. Hosted documentation/examples and locally verified tarballs do not
constitute an npm release or an API stability commitment.

## Identify the preview you are using

The package version `0.0.0` identifies the unreleased SDK family, not a unique
site build. Open <a href="../revision.txt" target="_self">revision.txt</a>
for the Git commit recorded by this site. In an authorized checkout, compare that value with
`git rev-parse HEAD`; a newer main commit or local validation does not prove
that the hosted site has been updated.

The same complete site archive contains the docs, generated API reference,
<a href="../manifest.json" target="_self">example manifest</a> and
example source files. Each manifest record names `sourcePath` and `path`, with
an optional `guidePath` (otherwise the examples index); its source entrypoint
is served under `/source/<sourcePath>` on that site. The entrypoint may import
shared files; use the guide's complete source archive where offered. These public source excerpts do not grant access
to the private repository or provide an independently installable SDK.

A local release check validates a checkout. Hosted CI acceptance validates its
named candidate. Deployment acceptance additionally requires activation and
public revision/browser verification. A queued, skipped or billing-blocked job
provides no deployment acceptance. Use the repository's
[Actions history](https://github.com/kwitosse/graphspotlight/actions)
(existing collaborators only) together with the public revision; test counts
and old evidence reports describe their particular revisions.

For current contracts, read [project status](./project-status.html), the
[API reference](./api/reference/index.html) and the guides together. The
[unreleased changelog](./changelog.html) is readable on this site. There is no published-version migration guarantee;
pin a checkout and compare API/guide changes before upgrading. Use the
[contribution and support paths](./contributing.html) or the
[synthetic reproduction guide](./support-reproduction.html) to report a problem;
a public support contact and response-time promise are not established.

## Validate a candidate

Use the repository's Node 22/pnpm toolchain in an authorized checkout with
Git history. A shallow standalone clone is sufficient for
the ordinary SDK and documentation checks:

```sh
pnpm install --frozen-lockfile
pnpm --dir examples/geo-maplibre install --frozen-lockfile
pnpm release:check
```

The local gate builds packages, runs units/types/lint/format, verifies
generated API drift, builds the site, and checks local browser workflows.
The new repository has a manual verification workflow. No push deploys the
site or publishes a package. Deployments and public visibility are separate
release decisions.

The explicit package checks serve different purposes:

```sh
pnpm artifact:check /tmp/graphora-artifacts.json
pnpm export:check /tmp/graphora-export-proof
```

The first installs actual tarballs outside the checkout and checks imports,
CPU behavior, installed declarations and the limited React SSR host. Separate
offline consumers check Angular component metadata and compile and render the
public Svelte component with the installed framework tools.
The second additionally requires matching Chromium and verifies real API/CLI
PNG/SVG/PDF outputs. Neither is a registry publish command.

## Prepare a prerelease candidate

Every user-visible change adds a changeset (`pnpm changeset`). To rehearse the
next fixed-family prerelease from a clean checkout of the committed revision:

```sh
pnpm release:candidate -- --expect 0.1.0-alpha.0
```

The output in `dist/release-candidate/` holds the tarballs, their hashes, the
dependency-ordered publish list and a release-notes draft for review. The
release check installs these same tarballs and verifies that their SHA-256
hashes match `artifact-evidence.json` before writing `candidate.json`. The
versioned manifests exist only in the temporary worktree; `main` keeps `0.0.0`
until an authorized release PR commits the `changeset version` result.

Publishing is a separate maintainer step. The inactive template
`release/publish-npm.workflow.yml` repeats the same rehearsal in GitHub Actions
and, only when its `confirm` input reads `publish <version>`, publishes the
tarballs with npm provenance through trusted publishing (OIDC, no stored npm
token) under the `alpha` dist-tag. Activating it requires npm rights for the
scope, a trusted-publisher entry on npmjs.com and a protected `npm-release`
environment; until then, no workflow in this repository can publish.

## Recorded release policy

- Library-owned implementation: MIT; preserved third-party licenses and notices
  apply to their own code/assets. Research/reference exports are not relicensed.
- Existing package namespace: `@graphspotlight/*`; authenticated ownership is still
  unverified, and unauthenticated 404 responses do not prove availability.
- Development versions stay `0.0.0`. The planned first registry candidate is a
  fixed package-family `0.1.0-alpha.0`, after actual release prerequisites.
- Package metadata uses GraphSpotlight contributors, the existing repository and issue
  URLs; funding and unverified side-effect assertions are intentionally omitted.
- Fixed-family Changesets in `alpha` prerelease mode and the
  `release:candidate` rehearsal are in place. No registry publication, token
  creation, OIDC permission change or trusted-publishing setup has been
  performed; the publish workflow exists only as an inactive template.

A registry release still needs real account/scope access, inspected final
artifacts and an explicit final publish instruction under the repository's
publishing policy. The prepared Changesets/candidate tooling does not
substitute for account rights.

## Compatibility expectations

Pin consumer work to a known repository revision, record it in reports and
read the [current capability status](./project-status.html),
[API reference](./api/reference/index.html) and example sources together.
Scoped optional packages keep browser/provider dependencies separate; consult
the individual entrypoint's environment requirements.

The [version and API policy](./versioning.html) defines the fixed family,
compatibility classification and remaining release infrastructure. The
[atomic-batch migration](./migrations/atomic-batches.html) demonstrates an actual
additive API adoption with an executable installed-artifact check.
