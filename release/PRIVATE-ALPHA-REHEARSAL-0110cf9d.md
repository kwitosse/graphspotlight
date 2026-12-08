# Private release rehearsal for #217 and #3

The neutral export is ready for private review. It represents the allowlisted inputs from private `main` at `0110cf9d4c67a5328d545d791efaaf0ce3ef20bc` (Git tree `e192ef4c0d474175e5eef9a9f507160b2e5ee5de`). GitHub reported the source commit signature as verified. The earlier v2 export supplied the allowlist and the transformations. Nine mapped files changed, including the release notes. The force implementation also needed one new source file, `packages/layouts/src/force-mass.ts`. The 436-path provenance ledger ties each selected file to its Git blob and records the SHA-256 of its upstream and exported bytes.

The cloud VM was authenticated to GitHub through the connector. Terminal Git lacked private-repo credentials, so the rehearsal used the checksummed v2 source archive and verified new bytes against the frozen Git tree. The archive itself has no Git history. The separate private tooling branch uses the real GraphSpotlight base commit.

## Reproduced artifacts

| File                              | SHA-256                                                            |
| --------------------------------- | ------------------------------------------------------------------ |
| `neutral-source-0110cf9d.tar.gz`  | `06e1b1f4957755f22b6eb939573286a72d15c31a6c2b18eff672ec4f131f0825` |
| `neutral-outputs-0110cf9d.tar.gz` | `a63b9cecbcec3f34d26b80aa97c07bbaeafc7dfd52b2be579edac55e25d5ea0e` |
| `TARBALL-SHA256SUMS`              | `13891b71a551224133f646446401f2c33271815ea0b7dfe9cacc8320c8cdd4a4` |
| `first-neutral-audit.json`        | `0218a368aac694ee0aa1cec888f0cc41233a13368818f8a321b14603e64b8cdb` |

Both runs used Node 22.23.5, pnpm 11.7.0, Python 3, and Chrome for Testing 149.0.7827.55. One ran from the transformed export with a frozen dependency install. The other verified the source checksums and installed the frozen build dependencies offline from a warmed build cache after unpacking the source archive into an empty directory. Both passed `pnpm build`, `pnpm docs:api` and `pnpm draft:assemble`.

The independent rebuild reproduced all **23 tarballs and 1,549 static files** byte for byte, including the normalized output archive. TypeDoc reported its existing warning about the undocumented `ItemChange` type in both builds. All 23 packed manifests were inspected, including dependency and peer declarations, executable and export targets, ordered conditional exports, lifecycle hooks, author, repository, homepage and support URLs. Runtime package edges have no cycles, and the Canvas starter packages do not pull in the separate GPU, ELK, GraphML or MapLibre adapters. GraphML and GEXF retain their SAXE license and notices. The export-browser tarball retains its bundled dependency notices. The root MIT license matches all 23 package copies. Browsers receive the SDK license and bundled third-party notices. The generated API retains the TypeDoc and Lunr license files.

The public-boundary audit checked all 1,233 tar members, all static files, three decoded TypeDoc indexes and the allowlisted sources. Synthetic positive and negative controls passed. The six carried-forward brand or screenshot holds stayed excluded. A separate email-pattern spot check found no matches in those inputs or outputs. `excluded-source-paths.txt` lists every tracked path outside the allowlist, and `private-host-inventory.json` records the separate visibility audit. These two files and the provenance ledger remain private.

## Installed browser checks

Vanilla and React used separate temporary apps and empty pnpm stores, with local `file:` tarballs and root overrides that confined their SDK and fixture dependencies to the exact rehearsed bytes. Vanilla used five SDK packages. React used six SDK packages and React 18.3.1. Both starters passed TypeScript checking, production bundling, a visible Canvas check, dependency selection, adding Payments and selection retention without browser errors or outside requests. Build tools came from the pinned rehearsal toolchain. The neutral output proves the quickstart flow on Chromium. GPU, ELK and GraphML were packed and audited with the family. This rehearsal makes no optional feature runtime or performance claims.

Use the two shipped tools to recheck the evidence after unpacking either build:

```sh
cd path/to/unpacked-source
sha256sum -c DRAFT-SOURCE-SHA256SUMS
pnpm install --frozen-lockfile --offline
pnpm build
pnpm docs:api
pnpm draft:assemble
cd -
python3 -B release/verify-private-export.py path/to/unpacked-source source-transforms.json
python3 -B release/check-registry-age.py
```

The build needs the pinned dependencies in the pnpm store and a matching Playwright Chromium install. Set `REHEARSAL_CHROMIUM` to the executable of the pinned Chrome for Testing headless shell when using the official mirror.

## Registry checks after separate publication approval

The package scope, host and version in this rehearsal are synthetic. `@snapshot-example/*` and `0.0.0-draft.0` use private manifests and reserved `example.invalid` metadata. The proposed first registry family follows the repository's existing `0.1.0-alpha.0` and `alpha` policy. Rebuild and review the actual approved npm scope, version, repository URL and publishable metadata before recording an exact release candidate. Keep the initially reviewed artifacts and hashes together.

In fresh registry consumers, use exact published versions and a clean registry config with no SDK overrides, local archives, workspace aliases, preexisting lockfile or populated cache. For both npm and pnpm, compare the installed package metadata, registry SHA-512 SRI and SHA-256 of the downloaded archive with the approved artifact manifest. Run both quickstarts from their installed registry dependencies. Confirm the intended `alpha` tag, internal exact version pins and registry attestation evidence. Verify provenance only on the real authorized public-source publication. npm's automatic OIDC provenance requires a public repository and a public package. [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/)

Use an exact version in the age check so another eligible version cannot hide an early block. A fresh synthetic loopback fixture observed the following with a one-day window.

| Client                                                                                                                   | Too new | Old enough | Missing publication time |
| ------------------------------------------------------------------------------------------------------------------------ | ------- | ---------- | ------------------------ |
| npm 11.19.1 with `--min-release-age=1`                                                                                   | Blocked | Installed  | Installed                |
| pnpm 11.7.0 with `minimumReleaseAge: 1440`, `minimumReleaseAgeStrict: true`, `minimumReleaseAgeIgnoreMissingTime: false` | Blocked | Installed  | Blocked                  |

For the strict npm verification, independently require a valid registry `time[version]` for each required version and enforce the same cutoff before accepting the install evidence. A "too new" outcome within the configured window is expected. Repeat the unrestricted smoke and the policy-constrained smoke in independently clean projects at the appropriate times, with no scope-wide age exceptions. The fixture uses loopback metadata and says nothing about registry ownership, actual published timestamps, or future install results. [npm release-age config](https://docs.npmjs.com/cli/v11/using-npm/config/#min-release-age) · [pnpm dependency resolution policy](https://pnpm.io/settings/dependency-resolution#minimumreleaseagestrict)

## Decisions and signoffs still open

| Decision                                 | Evidence required before approval                                                                                                                                                                                                                                                                                                                             |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Public source and metadata, #217         | The maintainer approves the exact public source hash, final name and URLs, separate clean-history target, selected docs, legal attributions and the intended asset list. Select which existing issue or PR text, if any, has explicit approval to move.                                                                                                       |
| npm identity and first-publish route, #3 | The authorized npm maintainer proves control of the intended scope and package names using authenticated account evidence. Record the permitted bootstrap method and any later OIDC workflow filename, source repo and environment. Confirm public provenance expectations on that approved source.                                                           |
| Public repository or site                | Owner approval for the exact target and content before visibility or deployment. Domain and DNS are separate infrastructure decisions.                                                                                                                                                                                                                        |
| Registry publication                     | Record separate owner authorization for exact version, scope, dist-tag, target and source/artifact digests after revision-specific review. Verify the approved registry, clean installs and attestation after release.                                                                                                                                        |
| External app acceptance, #4              | Keep historical INA and NetExplorer reports attributed to their tested builds. On an authorized consuming host run the actual app build with the intended package family, then verify graph rendering, its own detail panel, stable selection/camera/positions during refresh and removal of the selected edge. INA and NetExplorer remain separate evidence. |

The private repository is unsuitable for in-place visibility. The freeze audit enumerated 147 issues, 147 pull requests and 18 conversation comments. It checked review endpoints across all PRs and found private/research references in historical text. GitHub lists 147 workflow runs and 160 artifacts. Logs and binary artifacts have no public-content clearance and stay excluded with the private history, issues, PRs and review surfaces. GitHub exposes Actions history and logs when an existing repository becomes public. [GitHub repository visibility](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-visibility/setting-repository-visibility#making-a-repository-public)

Five guided team installs can supply feedback and are outside release gating. Real GPU and durability measurements remain separate under #10 and #18. The optional real-device editor check remains separate under #233. This run involved no public visibility, publication, staging, deployments, DNS changes, paid Actions or branch protection changes.
