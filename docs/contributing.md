# Contributing

A useful contribution can be a clearer guide, a small reproducible bug fix, or
an example that explains a common graph task. Read the
[GitHub contributor guide](https://github.com/kwitosse/graphspotlight/blob/main/CONTRIBUTING.md)
for the fork and review process. See [project status](./project-status.html) for
the current preview and release status.

## Run the project

Use Node.js **22.13+** and pnpm **11.7.0**. From a repository checkout:

```bash
pnpm install --frozen-lockfile
pnpm --dir examples/geo-maplibre install --frozen-lockfile
pnpm site:build
pnpm exec vite preview --outDir dist/site --host 127.0.0.1
```

Open the printed URL to explore the complete site. Use `pnpm docs:dev` for
shorter documentation editing cycles.

## Choose a focused task

Start with one of three prepared starter tasks in
`tests/fixtures/starter-tasks/README.md`. Each names a fixture,
the expected behavior, the files to change and the command that checks it.

Otherwise, start with a page that confused you, an example that behaves
unexpectedly, or a problem you can reproduce with a small graph. Search
[existing issues](https://github.com/kwitosse/graphspotlight/issues?q=is%3Aissue)
before starting.

For a bigger feature, explain the user's task and the current limitation first.
Maintainers can help narrow the scope.

## Make and verify a change

Use a branch or isolated worktree. Work from the repository root and keep guides under `docs/`. Follow the repository's
`AGENTS.md` when using an agent, and check the relevant spec before changing
broad library behavior.

During development, run the checks relevant to your change. Commit example-source and license changes before `pnpm site:build`. The
assembled site packages tracked example sources from Git and checks for drift. Before requesting merge,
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
any checks you could not run. Small PRs are easier to review and integrate while
other people work on the library.

The root `AGENTS.md` lists the contributor checks. Maintainers own merges
and releases.

## Report a problem

Include the example or page URL, exact reproduction steps, expected and actual
behavior, checkout revision, browser and operating system. Use synthetic graph
data and remove private information.

Use the [issue chooser](https://github.com/kwitosse/graphspotlight/issues/new/choose)
for bug reports, feature requests and documentation problems. For suspected
vulnerabilities or exposed credentials, follow the
[security policy](https://github.com/kwitosse/graphspotlight/security/policy).
