# Changesets

Graphora versions all `@graphspotlight/*` packages as one fixed family
(see `docs/versioning.md`). Every user-visible change adds a changeset:

```sh
pnpm changeset
```

Describe the change from the consumer's perspective (observable trigger and
result, environment requirements, and a **Breaking** section with migration
when needed). Internal refactors without consumer impact need no changeset.

The repository is in prerelease mode (`pre.json`, tag `alpha`), so
`pnpm changeset version` produces `0.1.0-alpha.N` versions, never a stable
version. Do not run `changeset version` or `changeset publish` on `main` by
hand: `pnpm release:candidate` rehearses the version bump in a temporary clean
checkout, and publication is a separate, explicitly authorised maintainer step
(`docs/releases.md`).
