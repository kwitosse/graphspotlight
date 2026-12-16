# Private release preflight

Run from the private repository after building the allowlisted export with the
rehearsal source and fixture lockfiles.

```sh
pnpm release:preflight /path/to/built-neutral-export /path/to/source-transforms.json --evidence /path/to/evidence.json
```

The preflight runs its five regression tests, verifies the real tarball
manifests and exact version pins, checks the cold-browser evidence, and runs
the six release-age fixtures. It uses Python 3.11+ without optimization.
The npm 11.19.1 and pnpm 11.7.0 pins apply only to the isolated fixture. Any
pin change requires reviewing all expected outcomes, including missing time.
The fixture uses an in-memory loopback registry, separate empty homes and
package-manager config, and no inherited credentials or proxy settings.
Third-party fixture packages are provisioned separately.

To reproduce the browser run, install dependencies from the source archive's
frozen pnpm lockfile and from the separate React 19 fixture lockfile. Set
`REHEARSAL_REACT19` to the React fixture directory, then run
`pnpm build`, `pnpm docs:api` and `pnpm draft:assemble` in that export.
Use matching Playwright Chromium, or set `REHEARSAL_CHROMIUM` to the pinned
Chrome for Testing headless shell. Vanilla and React use different empty apps
and pnpm stores. The optional fixture uses a third app and proves GraphML
round-trip, a real ELK Web Worker, software WebGL2 and explicit CPU and Canvas
fallbacks. The software renderer provides functional evidence. Physical GPU
behavior and performance require hardware evidence.

The neutral audit scans for known source, vendor and credential markers and
checks the expected license and notice bytes. Neither the marker patterns nor
the checked license inventory provide universal secret detection or legal
clearance. The public source, metadata, branding, assets and license scope
still require explicit review of the actual release candidate.

The pinned loopback fixture observes npm allowing missing publication time
and strict pnpm blocking it. Verify real registry timestamps independently
for a strict npm release-age decision. Keep actual clean registry installs,
public provenance and host acceptance tied to the approved public candidate.
The private preflight imposes no package-manager policy on adopters.

## Packed release candidate links

Run `pnpm release:candidate /absolute/path/to/candidate` from a clean commit.
Package metadata omits repository, home and issue URLs by default. The
candidate READMEs keep the exact source commit and replace checkout-relative
links with their labels. The output audit checks each shipped file for known
private and excluded paths and verifies MIT text and declared notices.

Pass `--public-repository https://github.com/OWNER/REPO` only after the target
is approved and publicly accessible. The command checks both the repository
visibility and the exact source revision anonymously before adding any
links. README links use that revision and manifests point to the validated
package directory. The neutral mock export uses its separate allowlisted
audit and synthetic coordinates.

For the owner-designated repository, use `--public-release` after the
separate public-source and visibility approvals. This profile pins the
repository URL and immutable GitHub repository ID. The candidate build
requires the repository and exact selected source revision to be anonymously
readable. The verified coordinates are limited to generated package metadata
and revision-pinned package README links. The rest of the tarball still
passes the existing private-content scan. The profile cannot be combined
with `--public-repository`. Without either option, the rehearsal continues
to omit repository links. The profile only builds a local candidate.
