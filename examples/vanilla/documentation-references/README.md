# Documentation reference explorer

A second real domain for WEB-11 / ADOPT-07: 14 actual first-party Graphora
documents and 11 literal directed Markdown link occurrences at
`fb0c3ec2a9322359e64ec258e88156275223ff41`. This is distinct from the real package
manifest dependency network; the existing commerce and geographic-service
fixtures remain explicitly fictional.

Question: **which curated pages link directly to Saved views?** The snapshot
answers Concepts Docs line 25 and JSON contracts and executable documentation
line 40. Select another topic to inspect its direct incoming links. These are
authored references, not prerequisites, usage analytics or an exhaustive corpus.

`src/dataset.json` retains the immutable revision, source path/title/category,
each source file SHA-256, full MIT notice and license hash. Private repository
source links require authorized access; real source data does not imply a
public SDK install, customer deployment or user study.

The local generator reads only immutable Git objects. It never reads live docs,
fetches a website or installs a parser:

```sh
node examples/vanilla/documentation-references/scripts/dataset.mjs --check
node --test examples/vanilla/documentation-references/tests/dataset.test.mjs
```

Run from graph-library. Omit --check only to regenerate the exact pinned snapshot.
The deliberate syntax subset, physical source identity, relative .md/.html
resolution, preserved fragments and exclusions are in the snapshot's policy and
the [spec](../../../../product/specs/documentation-reference-workflow.md).
Exclusion counts cover recognized literal links only, not every skipped Markdown
construct. Fragment existence is not validated. All edges preserve original
destination/label/line; repeated occurrences remain separate edges.

## Existing public building blocks

The example uses built public package exports through the existing Vanilla Vite
configuration. It creates one engine/source, reuses the existing shared Graph
and table, `createGraphExploration`, `attachGraphResultList`, `attachGraphInput`,
categorical style scales and public snapshot/interaction/viewport/layout APIs.
Directory categories are the actual curated folders. Legend swatches come from
the exact scale used for Canvas nodes; the unused missing-category fallback is
not shown as a fictitious document category. Node labels use short app-owned document names; full
titles and original path IDs stay in details and source data. Reference captions
use L<physical line>.<occurrence>, explained beside the graph. Their complete
authored text, destination and source path remain in selected details and search.
Public curved edge styling, unequal directory row spacing and small fixture-owned
vertical caption clearances reduce coincident midpoints. Dense crossings and some label crowding remain, especially on narrow
Canvas surfaces; this is not a collision-free layout or a global typography pass.

Search does not change the view filter or camera. Table filtering is explicit;
hidden references retain an explanation. Table/Canvas/list focus and selection
share engine state, while details show selected items and any separate logical
focus. Fit changes camera only. Reset clears both search surfaces, table filters,
selection/focus and restores directory-column positions and initial topic on the
same source. There is no navigation-history or saved-view implementation here.
Page retirement disposes owned listeners/presenters/input/table/engine.

After matching SDK artifacts have been built, a coordinator can build this
consumer with the existing configuration:

```sh
pnpm exec vite build examples/vanilla/documentation-references \
  --config examples/vanilla/vite.config.ts \
  --outDir ../../../dist/examples/vanilla/documentation-references \
  --emptyOutDir --base ./
```

Global manifest/build/navigation registration belongs to coordinator integration.
The focused consumer now has its own SDK TypeScript build, strict source
typecheck, targeted Vite build, lint and two Chromium visitor cases. The private
repository archive is `graph-library/review-artifacts/documentation-references-2026-11-18/`,
outside the automatically published site tree. It preserves original failures,
raw logs, screenshots, trace and exact source/build/snapshot hashes. This does
not claim installed-consumer, physical-device, complete-site or assistive
technology acceptance. Existing Geo/workspace recordings and browser reports
remain evidence for their named revisions only.
No new recording, publication, account or external data is involved.

Source-slice checks executed on 2026-11-18: **5/5 Node tests passed**, including
the two actual Saved views backlinks, extraction exclusions, exact immutable
snapshot bytes and all source/MIT hashes. The generator's separate `--check`
passed. The new handwritten files were formatted with the workspace's existing
Prettier. Final browser test freeze `d625eefe` passes 2/2 cases in one coherent
run with one worker and zero retries: actual question, original directed link,
immutable source line, table selection/filter, details and reset on the same
Canvas, plus the 390px workflow. The runtime files remain byte-identical to
`8e33ce62`; the test-freeze changes are harness and generator lint cleanup only.

App-only readability follow-up (2026-11-19): the two existing Chromium journeys
and a third case covering all 14 original document titles/IDs/hashes and all 11
literal link IDs/paths/authored texts pass together. Original authored phrases
remain searchable despite short display names. Immutable generator parity and
all five Node dataset checks pass. Settled native Canvas captures at 320, 390 and
1440 pixels show reduced text crowding; all labels are drawn. Conservative
11px text-advance-box diagnostics find no intersections in these initial views;
this does not establish collision avoidance during arbitrary pan/zoom or for
selected-label emphasis. Search and focus preserve rendered label positions
at those sizes. This bounded result does not close WEB-11/ADOPT-07 public-source
acceptance or the global visual audit.
