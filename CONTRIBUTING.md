# Contributing to GraphSpotlight

Search [open and closed issues](https://github.com/kwitosse/graphspotlight/issues?q=is%3Aissue) before
[reporting a bug, requesting a feature, or improving the docs](https://github.com/kwitosse/graphspotlight/issues/new/choose).
For a bug, include the package version or source commit, exact steps using
synthetic graph data, and the expected and observed behavior. The
[reproduction guide](docs/support-reproduction.md) has a safe runtime fixture.
Use the [security policy](SECURITY.md) for possible vulnerabilities or exposed
credentials.

## Send a pull request

1. Fork the repository and branch from current `main`. For a substantial change,
   first describe the user problem in an issue and agree on scope with a maintainer.
2. Follow the [development guide](docs/contributing.md#run-the-project) and
   [repository guide](AGENTS.md). Use the pinned pnpm version and frozen lockfiles.
   Add a regression test through a public entry point when applicable. Update
   relevant docs, examples, and Storybook coverage for public behavior.
3. Open a focused draft PR against `main`. Link the issue, describe the change,
   record the tested commit and exact results, and list any checks still pending.
   Mark it ready when it is ready for review. GitHub may hold fork checks for
   maintainer approval.

## Review

Reviewers check the reported behavior and acceptance criteria, public API and
saved-view compatibility, test evidence, and any docs, example or release-note
impact. State which feedback blocks merge and why. Contributors can respond
with a revision or the evidence that resolves it. Maintainers verify the current
head, applicable repository checks and [release policy](docs/releases.md) before
merging. See the [maintainer runbook](.github/MAINTAINING.md) for triage and
release follow-through.
