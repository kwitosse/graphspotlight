# Contributing to GraphSpotlight

You can help without writing code. Pick what fits:

| You want to                    | Go to                                                                                                                                |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| Suggest a feature or vote      | [Ideas](https://github.com/kwitosse/graphspotlight/discussions/categories/ideas)                                                     |
| Ask a question                 | [Q&A](https://github.com/kwitosse/graphspotlight/discussions/categories/q-a)                                                         |
| Show what you built            | [Show and tell](https://github.com/kwitosse/graphspotlight/discussions/categories/show-and-tell)                                     |
| Report a bug or a docs problem | [New issue](https://github.com/kwitosse/graphspotlight/issues/new/choose)                                                            |
| Report a security problem      | [Security policy](SECURITY.md), never a public issue                                                                                 |
| Find a first code task         | [Good first issues](https://github.com/kwitosse/graphspotlight/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22good%20first%20issue%22) |
| Take on something larger       | [Help wanted](https://github.com/kwitosse/graphspotlight/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22help%20wanted%22)              |

For a bug, include the package version or source commit, exact steps using
synthetic graph data, and the expected and observed behavior. The
[reproduction guide](docs/support-reproduction.md) has a safe runtime fixture.

## Send a pull request

1. Comment on the issue you want to take, so two people don't do the same work.
   For a new feature or a larger change, open an idea first and agree on the
   scope with a maintainer. Typos and small docs fixes need neither.
2. Fork the repository, branch from `main` and follow the
   [setup steps](docs/contributing.md#set-up-the-project).
3. Make one focused change. Add a regression test for a bug fix. If you use a
   coding agent, point it at [AGENTS.md](AGENTS.md).
4. If you changed a public export, run `pnpm api:update` and commit the result in
   `api/`. The pull request check fails when these files do not match the code.
5. Run the [checks](docs/contributing.md#check-your-change) and open a pull
   request against `main`. Link the issue and say what you checked. A draft with
   open questions is fine.

A maintainer has to approve the automated checks for a first pull request from
a fork, so they may not start right away.

`main` only accepts [signed commits](https://docs.github.com/en/authentication/managing-commit-signature-verification/signing-commits).
Please sign yours if you can. If they are unsigned, GitHub cannot merge your pull
request directly. A maintainer then carries the change over in a new pull request,
credits you as co-author and closes yours with a link to it.

## Review

A maintainer reviews the behavior, public API and saved-view compatibility,
tests, and any docs or example impact, and says which feedback blocks the merge.
There is no promised response time. Maintainers merge and release; see the [release policy](docs/releases.md) and the
[maintainer runbook](.github/MAINTAINING.md).

Contributions are published under the [MIT License](LICENSE).
