# Releases

Graphora remains a development preview at `0.0.0`. The source repository is
private. Hosted documentation/examples and locally verified tarballs do not
constitute an npm release or an API stability commitment.

## Validate a candidate

Use the repository's Node 22/pnpm toolchain in an authorized checkout:

```sh
pnpm install --frozen-lockfile
pnpm release:check
```

The release gate builds packages, runs units/types/lint/format, verifies
generated API drift, builds the complete site and checks its browser workflows
and deployable archive. Pull requests and main run the hosted gate. Successful
main builds additionally pass their verified archive to the separate deployment
job, which checks eligibility, activates it and verifies public HTTPS/Chromium.
This does not publish packages or change repository visibility.

The explicit package checks serve different purposes:

```sh
pnpm artifact:check /tmp/graphora-artifacts.json
pnpm export:check /tmp/graphora-export-proof
```

The first installs actual tarballs outside the checkout and checks imports,
CPU behavior, installed declarations and the limited React SSR host.
The second additionally requires matching Chromium and verifies real API/CLI
PNG/SVG/PDF outputs. Neither is a registry publish command.

## Recorded release policy

- Library-owned implementation: MIT; preserved third-party licenses and notices
  apply to their own code/assets. Research/reference exports are not relicensed.
- Existing package namespace: `@graphora/*`; authenticated ownership is still
  unverified, and unauthenticated 404 responses do not prove availability.
- Development versions stay `0.0.0`. The planned first registry candidate is a
  fixed package-family `0.1.0-alpha.0`, after actual release prerequisites.
- Package metadata uses Graphora contributors, the existing repository and issue
  URLs; funding and unverified side-effect assertions are intentionally omitted.
- No registry publication, token creation, OIDC permission change or trusted
  publishing setup has been performed by the preview workflow.

A registry release still needs real account/scope access, inspected final
artifacts and an explicit final publish instruction under the repository's
publishing policy. Changesets/provenance infrastructure should follow that
confirmed release path, not substitute for account rights.

## Compatibility expectations

Pin consumer work to a known repository revision, record it in reports and
read the [current capability status](./project-status.html),
[API reference](./api/reference/index.html) and example sources together.
Scoped optional packages keep browser/provider dependencies separate; consult
the individual entrypoint's environment requirements.
