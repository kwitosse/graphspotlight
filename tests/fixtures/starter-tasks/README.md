# Starter tasks

Three small, self-contained tasks for a first contribution. Each one names the
fixture, the expected behavior, the files to touch and the command that checks
it. None of them needs a new API, a spec change or knowledge of the research
archive. Each was solved once as a throwaway prototype on main `24773dbc` to
confirm the scope and the check commands; those prototypes were discarded.

Set up the workspace first as described in the root
[contributor guide](../../../docs/contributing.md). Run every command below from
the repository root.

`tests/starter-tasks.test.ts` pins the current behavior of these fixtures, so
`pnpm test tests/starter-tasks.test.ts` passes before you start. When your
change alters that behavior on purpose, update the expectation in the same PR.

Two practical notes from trying the tasks in a fresh checkout:

- `pnpm site:build` (and therefore every browser check) refuses to run while
  the working tree has uncommitted or untracked files. Commit your change on
  your branch first, then build.
- Browser checks need the Playwright Chromium version that matches the
  lockfile. Install it as described in the
  [workspace README](../../../README.md#development-commands).

| ID  | Issue | Kind          | Size        | Area                          |
| --- | ----- | ------------- | ----------- | ----------------------------- |
| S1  | #375  | Documentation | about 1 h   | `@graphspotlight/analytics`   |
| S2  | #376  | Small fix     | about 1–2 h | `@graphspotlight/adapter-csv` |
| S3  | #377  | Example       | about 1–2 h | GraphML exchange example      |

## S1: Document degree metrics and connected components

**Problem.** The [analytics guide](../../../docs/guides/analytics.md) mentions
`createDegreeMetrics` and `createWeaklyConnectedComponents` in one sentence
("Existing analytics also include …") but shows no code and does not explain
how they count. Readers have to read the source to learn that an undirected
edge counts in both directions and that a self-loop adds one incoming and one
outgoing degree.

**Fixture.** [`degree-components.json`](./degree-components.json): seven
services with directed edges, one undirected edge (`api-cache`), one self-loop
(`worker-retry`), a second component and an isolated node.

**Expected behavior.** Add a short section to the guide, for example
"Degrees And Components", with a code sample that loads the fixture graph and
calls both helpers. The text explains, using the fixture's results:

| Node      | inDegree | outDegree | degree |
| --------- | -------- | --------- | ------ |
| `gateway` | 0        | 1         | 1      |
| `api`     | 2        | 2         | 4      |
| `worker`  | 2        | 1         | 3      |
| `cache`   | 1        | 1         | 2      |
| `billing` | 0        | 1         | 1      |
| `ledger`  | 1        | 0         | 1      |
| `archive` | 0        | 0         | 0      |

- `api` has degree 4 because the undirected `api-cache` edge counts as both
  incoming and outgoing for each endpoint.
- `worker` has one incoming and one outgoing degree from its self-loop.
- Components come back in node order:
  `[["gateway", "api", "worker", "cache"], ["billing", "ledger"], ["archive"]]`.
  Edge direction is ignored, and an isolated node forms its own component.
- Both helpers read the supplied snapshot only, like the rest of the guide.

Keep the existing one-sentence mention or replace it with a link to the new
section. Do not change package code.

**Files.** `docs/guides/analytics.md`.

**Check.**

```bash
pnpm test tests/starter-tasks.test.ts
pnpm exec prettier --check docs/guides/analytics.md
pnpm docs:contracts:check
git commit -am "docs: explain degree metrics and components" && pnpm site:build
```

Then open the page with `pnpm docs:dev` and read it at desktop and mobile
width.

## S2: Hint at the delimiter when a CSV header has one column

**Problem.** A semicolon-separated file, as spreadsheet programs often export
it in many European locales, parsed with the default comma delimiter yields a
single header column `id;label`. The adapter then reports every mapped column
as absent: `Mapped column "id" is absent from the header.` The message does not
say why, so users assume their column mapping is wrong.

**Fixture.** [`semicolon-nodes.csv`](./semicolon-nodes.csv) and
[`semicolon-edges.csv`](./semicolon-edges.csv). With `{ delimiter: ';' }` both
import; with the default delimiter they produce five `CSV_MAPPING` issues.

**Expected behavior.** When a table's header has exactly one column and that
column name contains one of `;`, tab or `|`, each "absent from the header"
message for that table ends with a hint naming the likely delimiter, for
example:

```text
Mapped column "id" is absent from the header. The header has a single column; is the delimiter ";"?
```

- Issue codes, `table`, `line`, `column` and `field` stay exactly as they are.
  Only the message text grows.
- A header with two or more columns, or a single column without one of those
  characters, keeps today's message unchanged.
- No automatic delimiter detection: the import still fails, it only explains
  itself.

Add a regression test to `tests/csv-adapter.test.ts` that reads the fixtures
and asserts the hint for `";"`, plus one case that a normal single-column
header (for example `name`) gets no hint. Leave the existing pin in
`tests/starter-tasks.test.ts` as it is: it checks codes and fields, which must
not change.

**Files.** `packages/adapter-csv/src/graph-import.ts` (the `mapping` function),
`tests/csv-adapter.test.ts`.

**Check.**

```bash
pnpm test tests/csv-adapter.test.ts tests/starter-tasks.test.ts
pnpm build
pnpm lint
```

The CSV import example shows these messages, so also run
`git commit -am "fix(csv): hint at delimiter" && pnpm site:build && pnpm test:e2e:built tests/e2e/csv-import.spec.ts`.

## S3: Restore the sample in the GraphML example

**Problem.** The [GraphML exchange example](../../../examples/vanilla/graphml/)
has a "Try unsupported port fixture" button. It writes a rejected document into
the source field, and the graph correctly stays unchanged. After that, or after
any manual edit, the only way back to the working sample is reloading the page.

**Fixture.** The `fixture` constant in `examples/vanilla/graphml/src/main.ts`
(three services, four edges including a parallel edge, a self-loop and an
undirected edge). The port variant is built from it by the `#invalid` handler.

**Expected behavior.**

- A "Restore sample" button sits next to the existing exchange buttons.
- Clicking it puts the original sample back into the GraphML source field and
  imports it, so `#status` returns to `data-state="ready"` and the graph shows
  the nodes `001`, `api`, `queue` again.
- It works after the port fixture and after a manual edit. Keyboard users
  reach it with Tab in the natural order.

Extend `tests/e2e/graphml.spec.ts` (or add a second test in it): click
`#invalid`, check that the source contains `<port`, click the new button, then
check that the source no longer contains `<port`, the status is ready and the
snapshot node IDs are `["001", "api", "queue"]`.

**Files.** `examples/vanilla/graphml/index.html`,
`examples/vanilla/graphml/src/main.ts`, `tests/e2e/graphml.spec.ts`.

**Check.**

```bash
pnpm exec prettier --check examples/vanilla/graphml tests/e2e/graphml.spec.ts
git commit -am "examples: restore GraphML sample" && pnpm site:build
pnpm test:e2e:built tests/e2e/graphml.spec.ts
```

Include a screenshot of the example with the new button in the PR.

A follow-up of the same shape exists for the GEXF example
(`examples/vanilla/gexf/`, "Try unsupported hierarchy fixture"). Take it as a
separate PR once S3 is merged, so both examples behave the same.

## After a starter task

Open a pull request as described in the [contributor guide](../../../docs/contributing.md) and link the
starter task by its ID (S1, S2 or S3). Maintainers review scope, correctness
and validation; there is no promised response time.
