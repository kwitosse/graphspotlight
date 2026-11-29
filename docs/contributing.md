# Contributing

A useful contribution can be a clearer guide, a small reproducible bug fix, or
an example that explains a common graph task. GraphSpotlight is currently a development
preview; working on the source requires repository access. See
[project status](./project-status.html) for the public-release plans.

## Run the project

Use Node.js **22.13+** and pnpm **11.7.0**. From a repository checkout:

```bash
cd graph-library
pnpm install --frozen-lockfile
pnpm --dir examples/geo-maplibre install --frozen-lockfile
pnpm site:build
pnpm exec vite preview --outDir dist/site --host 127.0.0.1
```

Open the printed URL to explore the complete site. Use `pnpm docs:dev` for
shorter documentation editing cycles.

## Choose a focused task

Repository collaborators can start with one of three prepared starter tasks in
`graph-library/tests/fixtures/starter-tasks/README.md`. Each names a fixture,
the expected behavior, the files to change and the command that checks it.

Otherwise, start with a page that confused you, an example that behaves
unexpectedly, or a problem you can reproduce with a small graph. Existing
collaborators can use the repository's **Issues** tab and the bug report,
documentation feedback, or feature request templates.

For a bigger feature, explain the user's task and the current limitation first.
Maintainers can help narrow the scope. You do not need to read the research
archive or design a new API to report a problem.

## Make and verify a change

Use a branch or isolated worktree. Keep source changes under `graph-library/`
and public documentation under `graph-library/docs/`. Follow the repository's
`AGENTS.md` when using an agent, and check the relevant spec before changing
broad library behavior.

During development, run the checks relevant to your change. Commit on your
branch before `pnpm site:build` or a browser check; the site build stops while
the working tree has uncommitted or untracked files. Before requesting merge,
run the full gate:

```bash
pnpm release:check
```

It checks the packages, types, formatting, generated API reference and browser
journeys. For a visible site change, inspect the result at desktop and mobile
sizes. For a bug fix, add a regression test that would catch the failure.

Generated API pages come from the public package entrypoints and documentation
comments. Update those sources, then run `pnpm docs:api`; do not hand-edit the
reference HTML.

## Website and demo appearance

The home page, gallery, example shell and documentation share the product
tokens in `examples/shared/product.css`. `docs/.vitepress/theme/custom.css`
applies the same tokens to VitePress. Use the existing light and dark values
when adding a visitor-facing control or panel.

| Element           | Use in the website and examples                                                                                                                                                                                                                                 |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page and panel    | `--product-page`, `--product-surface`, `--product-line`, `--product-radius` and `--product-gap`. Keep the primary graph visible when rearranging an optional side panel.                                                                                        |
| Text and headings | `--product-font` starts with Inter and falls back to system sans-serif. Use `--product-text` for primary text and `--product-muted` for supporting copy. The page's leading heading names the task.                                                             |
| Buttons and forms | Use compact text labels and the shared hover, pressed, focus-visible and disabled states. `--product-accent` and `--product-on-accent` pair primary action colors. `--product-control` and `--product-focus` distinguish a control boundary and keyboard focus. |
| Icons and status  | Give interactive icons an accessible name. Decorative icons beside visible text can stay hidden from assistive technology. Use status text for loading, error and success, with color as another cue.                                                           |
| Code              | Use the VitePress or source viewer code surface, local scrolling for wide lines and a keyboard-reachable copy control. Keep the source and its link tied to the built example.                                                                                  |

Demo pages opt into the shared shell and follow the site's appearance setting.
An example with explicit named palettes can keep those palettes in the graph
while the surrounding page follows the site. Existing shell, gallery and
documentation appearance tests cover the theme and control states. Review full
screens of the specific task in both schemes at desktop and 390 px against the
built site. Check the reading order, keyboard focus and graph state alongside
the screenshots.

## Request review

Explain what problem the change solves, how the result behaves, and what you
checked. Link the issue and include a screenshot for a visible change. Mention
any checks you could not run. Small PRs are easier to review and integrate while
other people work on the library.

The root `CONTRIBUTING.md` contains the full repository workflow. Maintainers
own scope, merges and releases; review timing is currently best-effort.

## Report a problem

Include the example or page URL, exact reproduction steps, expected and actual
behavior, checkout revision, browser and operating system. Use synthetic graph
data and remove private information.

Repository collaborators can file ordinary bugs in **Issues**. A public support
route will be documented when the project opens. For suspected vulnerabilities
or exposed credentials, follow the repository's `SECURITY.md` and use the private
maintainer channel rather than an ordinary issue.
