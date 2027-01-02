---
search: false
---

# Releases

The public npm alpha is `0.1.0-alpha.11`. Install it with the
[starter guide](getting-started/isolated-consumers.md#run-the-starter-in-a-new-project).
That package family was built from revision
`092ff932ab83f9915d3ec6469e661df395f2ef20`. The examples and docs also record
their own build revision.

## Identify the preview you are using

Source-checkout previews share package version `0.0.0`. For a particular
site build, use its Git commit. Open <a href="../revision.txt" target="_self">revision.txt</a>
for the Git commit recorded by this site. In an authorized checkout, compare that value with
`git rev-parse HEAD`; keep the preview, example sources and tarballs tied to that commit.

The same complete site archive contains the docs, generated API reference,
<a href="../manifest.json" target="_self">example manifest</a> and
example source files. Each manifest record names `sourcePath` and `path`, with
an optional `guidePath` (otherwise the examples index); its source entrypoint
is served under `/source/<sourcePath>` on that site. The entrypoint may import
shared files; use the guide's complete source archive where offered. The examples import the SDK separately. Follow the
[installed-consumer guide](getting-started/isolated-consumers.md) to install it.

Local and manual CI results apply to the revision each run tested.
A future deployment needs its own revision and browser verification.

For current contracts, read [project status](./project-status.html), the
[API reference](./api/reference/index.html) and the guides together. The
[unreleased changelog](./changelog.html) is readable on this site. Alpha versions carry no migration guarantee;
pin an exact version or checkout and compare API/guide changes before upgrading. Use the
[contribution and support paths](./contributing.html) or the
[synthetic reproduction guide](./support-reproduction.html) to report a problem;
there is no promised response time.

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
API changes, builds the site, and checks local browser workflows.
The repository has a manual verification workflow. No push deploys the
site or publishes a package. Site deployments and npm publications are
separate release decisions.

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
pnpm release:candidate -- --expect 0.1.0-alpha.12
```

The output in `dist/release-candidate/` holds the tarballs, their hashes, the
dependency-ordered publish list and a release-notes draft for review. The
release check installs these same tarballs and verifies that their SHA-256
hashes match `artifact-evidence.json` before writing `candidate.json`. The
versioned manifests exist only in the temporary worktree; `main` keeps `0.0.0`.

Two files on `main` tell the rehearsal what is already on npm:
`release/published.json` names the last published version and its source
revision, and the `changesets` list in `.changeset/pre.json` names the changesets
it contained. The rehearsal advances from that version, includes only newer
changesets in the release notes and refuses a version that is not newer. After
each publication, update both files together with the version stated in the docs.
Keep published changeset files until the prerelease line ends.

Inspect a retained candidate locally with:

```sh
node scripts/publish-verified-family.mjs --inspect dist/release-candidate
```

A retained archive from a private rehearsal stays private.

## Publish an approved version

The manual workflow `.github/workflows/publish-npm.yml` publishes the family with
npm [trusted publishing](https://docs.npmjs.com/trusted-publishers), which adds a
provenance attestation to every package. No npm token is stored in GitHub. Each
package must once allow this workflow as its trusted publisher. Every version is
published under `latest`, so an install without a tag gets the newest version.

1. Build and review a candidate from the exact `main` commit with
   `--public-release`. Review source, licenses and installed-consumer evidence.
2. Obtain explicit publication approval for that version.
3. Dispatch the workflow on `main` with the version, that commit and the SHA-256
   of the reviewed `CONTENT-SHA256` file. A different commit or different package
   contents stop the run before anything is published.
4. Check the `latest` tag, integrity and provenance on npm, then update the
   published state and docs as described above.
5. Add the bill of materials to `release/sbom/`. The candidate contains it as
   `<version>.cdx.json`, but the workflow packs the archives again, so create it
   from the published ones. Do this on the published revision, because the
   third-party versions come from its lockfile. Get the archives with `npm pack`.

   ```sh
   node scripts/sbom.mjs <tarballs> <revision> release/sbom/<version>.cdx.json
   ```

The build job checks the archives in installed consumers. A separate job, which
installs no project dependencies, publishes those same bytes in dependency order.
If publication stops partway, re-run only the failed job: it reuses the archives,
skips identical published packages and refuses conflicting ones. Do not start a
new run for a partly published version, because repacking changes archive bytes.

### Release a package for the first time

npm only accepts a trusted publisher for a package that exists. A new trusted
publisher also expires after two days without a successful publication, so do
this right before the release, after its candidate is approved. The package owner
confirms the last command with two-factor authentication.

1. Sign in with `npm login` and use npm 11.15 or later.
2. In an empty directory, create a `package.json` with the name of the package and
   the version `0.0.0`, and run `npm stage publish --access public`. npm creates
   the package with the public placeholder `0.0.0-stage`. Do not stage the
   version that you are about to release, because that reserves its number.
3. Allow the workflow:

   ```sh
   npm trust github @graphspotlight/<name> --file publish-npm.yml \
     --repo kwitosse/graphspotlight --allow-publish
   ```

4. Dispatch the workflow as described above.
5. When the new version is on npm, reject the staged `0.0.0` with
   `npm stage reject <stage-id>`. Never do this earlier: while `0.0.0-stage` is the
   only version, npm also removed the package after the rejection.

`create-graphspotlight` has its own version and workflow, `publish-create.yml`. It
installs the `latest` packages, so an alpha does not need a new version of it. For its
first version, follow the same steps with that file name.

If npm refuses one package, the run publishes all others that do not depend on it
and then fails. Fix the cause and re-run only the failed job.

## Recorded release policy

- Library-owned implementation: MIT; preserved third-party licenses and notices
  apply to their own code/assets. Research/reference exports are not relicensed.
- Package namespace: `@graphspotlight/*`. The first 23 packages were published on
  December 15, 2026 as the fixed family `0.1.0-alpha.0`. `adapter-diagram` followed
  with `0.1.0-alpha.6`, `adapter-neo4j` with `0.1.0-alpha.7`, `event-timeline`
  with `0.1.0-alpha.9` and `standalone` with `0.1.0-alpha.10`.
- Development versions stay `0.0.0`. `0.1.0-alpha.1` and `0.1.0-alpha.2`
  were published on December 23, 2026, `0.1.0-alpha.3`
  and `0.1.0-alpha.4` on December 24, `0.1.0-alpha.5` on December 25, and
  `0.1.0-alpha.6` and `0.1.0-alpha.7` on December 27, `0.1.0-alpha.8` on
  December 28, `0.1.0-alpha.9` and `0.1.0-alpha.10` on December 30, 2026, and
  `0.1.0-alpha.11` on January 2, 2027. The next registry candidate is `0.1.0-alpha.12`.
- The root MIT notice retains its original contributor attribution. Verify the
  author and repository fields in each packed manifest against the approved
  public source and retained notices before release.
- Fixed-family Changesets in `alpha` prerelease mode and the
  `release:candidate` rehearsal are in place. Publication runs only through the
  manual trusted-publishing workflow.
  `0.1.0-alpha.1` is the first version with npm provenance attestations.

Each registry release still needs account/scope access, inspected final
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
