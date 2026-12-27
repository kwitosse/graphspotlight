# Reproduce a runtime problem safely

Start with a synthetic graph and reproduce one failing action through public
APIs. Do not attach a production graph, a full console log, arbitrary error
objects, asset URLs or a saved application state. Review the final JSON before
sharing it through your agreed support channel.

The copyable fixture is
`scripts/support-reproduction/fixture.ts`.
It imports public packages only. It runs in Node without a DOM, mounted renderer,
browser, worker or network. Its image loader deliberately rejects locally.

```ts
import { runSupportReproduction } from './fixture.js'

const packet = await runSupportReproduction({
  runtime: 'node',
  // Supply reviewed values from your build/installed package metadata:
  engineVersion: '0.0.0',
  // revision: '<actual full 40-character source commit>',
  record: false // default; no diagnostic history or clock
})
// Review packet locally before sharing. Nothing is transmitted automatically.
```

Version and revision are application-owned claims, not SDK discovery. Omit
unknown values: the packet says `unavailable`. Read the version from the installed
package manifest and record the source commit used to build those artifacts;
do not copy a branch name or infer a commit from the current website. Environment
family is allowlisted; browser/OS stay unavailable until you add reviewed facts
manually. Do not pass arbitrary user strings as build metadata. Format validation
cannot determine whether a version suffix contains a secret.

## What the fixture proves

| Action                               | Public evidence                                         | Job promise   |
| ------------------------------------ | ------------------------------------------------------- | ------------- |
| Complete synthetic layout            | `layout:completed`                                      | resolves      |
| Change graph while layout is pending | `layout:stale`, `graph-changed`                         | rejects       |
| Start a newer layout                 | older `layout:cancelled`, `superseded`; newer completes | older rejects |
| Cancel the returned handle           | `layout:cancelled`, `cancelled`                         | rejects       |
| Reject the synthetic layout          | `layout:error`                                          | rejects       |

Each terminal is correlated to the returned handle's runId inside the fixture;
IDs are discarded before exporting. Rejection messages are never used to guess
status. Late results for stale/cancelled/superseded work cannot change the source
version. This does not exercise browser Worker execution or prove physical paint.

Known phase errors use separate public boundaries: `GraphStyleEvaluationError`
from `setStyleRules`, image asset `error` state from the injected cache loader,
and `layout:error`. No error message, cause, URL, rule/item ID or layout name is
copied. Internal layout subphases, arbitrary render-error phases and full active
job metadata are unavailable. Do not infer asset/style failures from a generic
`render:error` or from a diagnostic counter.

Set `record: true` for an explicit bounded interval of existing lifecycle history
(16 entries here). Timing stays disabled. The packet includes an actual scalar
snapshot and reports capability limits; the fixture disposes diagnostics and
destroys the engine in `finally`. For an application, capture via a user action
and dispose your controller on teardown. See [runtime diagnostics](concepts/runtime-diagnostics.md).
The optional inspector remains a separate exploration feature; this workflow
adds no debug UI, polling, background listener or upload endpoint.

## Verify the installed consumer

From the repository root, with dependencies already installed, run:

```sh
node scripts/check-support-reproduction.mjs /tmp/graphora-support-proof
```

This uses the existing isolated artifact harness: it cleans/builds this checkout,
packs the package family, installs into a temporary npm consumer using local
artifacts, checks strict TypeScript against installed declarations, and runs the
fixture against installed runtime files. Do not run it against a checkout whose
build artifacts another task currently owns. No publication occurs. The consumer
has network/timer tripwires and verifies zero clock calls in both modes, terminal
ownership, cleanup and private-data sentinels. Source units alone are not proof
of installed artifacts.

`packets.json` is the reviewable synthetic support output.
`verification.json` contains local build/install provenance and paths for internal
review; it is not a support attachment. The check is an executable recipe;
committed evidence must state the exact revision actually checked.

Copy the [support report template](support-reproduction-template.md), replace
private input with a small synthetic fixture, and attach only reviewed output.

The [local integration inspector](guides/integration-inspector.html) adds an
optional three-node example with actual fixture callback evidence, correlated
layout terminals and an explicit redacted preview. It reuses this separate support
recipe; it does not replay an arbitrary application or infer generic style winners.

## Record a problem with mouse input

Some problems need an exact order: press, drag, a data update in the middle,
release. The <a href="/storybook/?path=/story/input-trace--record-and-replay" target="_self">input trace recipe</a>
writes this order down as a small JSON file and plays it again on a new graph.

- **It contains** pointer positions in the graph, rounded node positions, which
  nodes are connected, and the results: whether an update waited, whether a
  selection was proposed or cancelled, and whether its proposal was still valid.
- **It leaves out** IDs, labels, data, attributes and error texts. Nodes are
  called `n1`, `n2` and so on. Nothing is sent anywhere. Read the file before you
  share it, because positions and connections can also say something about you.
- **It has a limit.** Later steps are counted in `lost`, and such a recording is
  refused instead of replayed in part.

Copy `input-trace.ts` into your app for the time of the investigation. It covers
the mouse, rectangle selection, `updateGraph` and the selection callback. The
engine reports node drags and layouts in its own events, see
[runtime diagnostics](concepts/runtime-diagnostics.md).
