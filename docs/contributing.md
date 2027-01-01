# Contributing

You can help with an idea, a bug report, a clearer guide or code.

- **Suggest a feature:** post it in
  [Ideas](https://github.com/kwitosse/graphspotlight/discussions/categories/ideas),
  or upvote an existing one. Votes and concrete use cases help decide what comes
  next. The [roadmap](./roadmap.html) shows the current plan.
- **Ask a question:** use
  [Q&A](https://github.com/kwitosse/graphspotlight/discussions/categories/q-a).
- **Report a bug or a docs problem:** [open an issue](#report-a-problem).
- **Write code or docs:** read on.

## Pick a task

[Good first issues](https://github.com/kwitosse/graphspotlight/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22good%20first%20issue%22)
name the files to change, the expected result and the command that checks it.
[Help wanted](https://github.com/kwitosse/graphspotlight/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22help%20wanted%22)
lists larger tasks. Comment on an issue before you start, so two people don't do
the same work.

You can also fix a page that confused you or an example that misbehaves. For a
new feature, post an idea first and agree on the scope with a maintainer.

## Set up the project

Use Node.js **22.13+** and pnpm **11.7.0**. Fork the repository, clone your fork
and run:

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm test
```

To see your change, start the part you are working on:

| You change            | Run                                                                                  |
| --------------------- | ------------------------------------------------------------------------------------ |
| A guide under `docs/` | `pnpm docs:dev`                                                                      |
| A Storybook story     | `pnpm storybook:dev`                                                                 |
| An example or a demo  | the [complete site](#build-the-complete-site)                                        |
| A package             | the matching test, for example `pnpm test tests/csv-adapter.test.ts`, then its story |

### Build the complete site

This builds the home page, examples, docs and Storybook together. Commit your
changes first: the build packages the example sources from Git and stops if the
working tree has uncommitted files.

```bash
pnpm --dir examples/geo-maplibre install --frozen-lockfile
pnpm site:build
pnpm exec vite preview --outDir dist/site --host 127.0.0.1
```

## Check your change

Run this before you open a pull request:

```bash
pnpm --dir examples/geo-maplibre install --frozen-lockfile
pnpm check
```

The first line is needed only once. `pnpm check` builds the packages, then runs
the tests, type check, lint, format and the checks for generated files. It lists
all failures at the end and takes about a quarter of an hour on four processor
cores.

`pnpm format:write` fixes formatting. The pull request checks build the site and
run the Storybook browser tests for you. Maintainers run the full gate,
`pnpm release:check`, before a release.

For a bug fix, add a regression test that would catch the failure. For a visible
change, look at the result at desktop and mobile sizes. The root
`AGENTS.md` lists the rules for public API changes, and coding agents should
start there.

The files in `api/` list every public export with its signature. When a change to
them is intended, run `pnpm api:update` and commit the result, so that a
reviewer sees it. `pnpm api:check` compares them with the built packages and
names every added, removed or changed export.

Generated API pages come from the public package entrypoints and documentation
comments. They are not in Git. The site build makes them, and `pnpm docs:api`
makes them alone.

## Maintain the Storybook catalog

Public capabilities, options, events and interactions need an executable
Storybook scenario or a verified change to an existing scenario. Include
copyable code using public entry points, a synthetic fixture, an observable
result and a regression test. Update the mapping when you add a gallery
feature tag. Keep existing story IDs addressable when moving or renaming
stories.

Install the dependencies, including those for the geographic demos, and start
the complete local preview from the repository root.

```bash
pnpm install --frozen-lockfile
pnpm --dir examples/geo-maplibre install --frozen-lockfile
pnpm storybook
```

Open [the catalog at localhost](http://127.0.0.1:6006/storybook/). This command
builds and serves the same site as CI, including API search, embedded examples,
the documentation and the source links. Start `pnpm storybook:preview` to
serve an existing build.

Use `pnpm storybook:dev` and open
[the Storybook development server](http://127.0.0.1:6006/) for hot reloading
while editing a story. Its API index uses the generated coverage map. Demo
previews, guides and source links require the complete site preview.

Run `pnpm storybook:smoke` and `pnpm storybook:coverage` against the assembled
site. The hosted PR check reports coverage in its job summary.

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
any checks you could not run. Small pull requests are easier to review.

Maintainers own merges and releases. There is no promised response time. The
[GitHub contributor guide](https://github.com/kwitosse/graphspotlight/blob/main/CONTRIBUTING.md)
describes the review.

## Report a problem

Include the example or page URL, exact reproduction steps, expected and actual
behavior, checkout revision, browser and operating system. Use synthetic graph
data and remove private information.

Use the [issue chooser](https://github.com/kwitosse/graphspotlight/issues/new/choose)
for bugs and documentation problems. For suspected
vulnerabilities or exposed credentials, follow the
[security policy](https://github.com/kwitosse/graphspotlight/security/policy).
