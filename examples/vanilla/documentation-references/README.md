# Documentation reference explorer

Explore eight directed Markdown link occurrences across 14 first-party
GraphSpotlight documents. The dataset is identified by a hash of its source
files and license.

Question: **which curated pages link directly to Saved views?** The snapshot
answers Concepts Docs line 25 and JSON contracts and executable documentation
line 40. Select another topic to inspect its direct incoming links. These are
authored references, not prerequisites, usage analytics or an exhaustive corpus.

`src/dataset.json` retains the immutable revision, source path/title/category,
each source file SHA-256, full MIT notice and license hash. Private repository
source links require authorized access; real source data does not imply a
public SDK install, customer deployment or user study.

The generator reads the curated source files and MIT license from this
checkout. Check the snapshot without contacting a remote service:

```sh
node examples/vanilla/documentation-references/scripts/dataset.mjs --check
node --test examples/vanilla/documentation-references/tests/dataset.test.mjs
```

Run from the repository root. When a curated page changes, run the generator
without `--check`, then review and commit the regenerated dataset. Source
links on GitHub point to the current `main` branch, which can move after capture.
The deliberate syntax subset, physical source identity, relative .md/.html
resolution, preserved fragments and exclusions are in the snapshot's policy and
the spec.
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

The top-level manifest registers this example. The focused checks cover SDK
TypeScript, the example build, dataset extraction and two Chromium visitor cases.
The execution record below applies to its original revision.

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
