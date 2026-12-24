---
search: false
---

# Host-local cut and paste pilot

**Refs #229.** The pilot transfers a closed synthetic pair from Intake to
Review in the same application-owned graph. Both areas share one store and one
batch boundary. The runnable example is the **Cut from Intake and confirm paste
into Review** story. <a href="../../storybook/?path=/story/local-cut-paste--intake-to-review" target="_self">Open the story</a>.

## Existing coverage

- The Clipboard and undo story copies a selection, gives the duplicate fresh
  IDs and can undo the insertion. The originals stay in place.
  <a href="../../storybook/?path=/story/subgraph-edit-history--replay-clipboard" target="_self">Open the clipboard story</a>.
- The prepared-placement candidate for #212 previews a copy from a kit and
  confirms insertion in a target graph. The kit stays available for reuse.
  Reviewed candidate: `0728b796f5cb846977d6943b815b8c3592dbbc30`.
- The editing package supplies the in-memory copy, an external-link rejection
  policy and a paste planner with host-selected IDs. Source retirement at
  confirmation belongs to the host. See `packages/editing/src/clipboard.ts`.

## Qualified workflow

1. **Preview cut** copies Scan, Pack and their internal link in memory.
   It reserves the names by convention only and shows the three proposed ID
   mappings. The source stays live. An outgoing or incoming boundary link, a
   missing source node or an occupied Review ID prevents a ready preview.
2. **Cancel cut** discards the proposal. **Confirm paste into Review** consumes
   it once. A change to the store version requires a new preview, including a
   later edit to the source or a competing claim on a Review ID.
3. Confirmation applies the planned additions and retires the two original
   nodes in one validated batch. Removing the originals retires their internal
   link. Subscribers observe the complete transfer. The pilot keeps direction,
   ports and ordinary record attributes and offsets each position by 80 world
   units vertically. A post-commit observer exception is reported as committed.

Run `pnpm exec vitest run tests/local-cut-paste.test.ts` for cancellation,
collision, host edits, graph replacement and publication checks. The browser
test exercises the explicit preview, cancel and confirm controls.
Run `pnpm storybook:smoke local-cut-paste.spec.ts --project=chromium` against
the assembled site.

## Deferred decisions

**External drop targets.** The same-store batch establishes the commit boundary
for this pilot. For another window, document or application, a host would need
an agreed destination, acceptance and a recovery policy when either side closes
or fails. Defer external transfer until a concrete host can exercise those
cases.

**Custom style codec.** The synthetic fixture uses plain node and edge
attributes that the existing planner copies. Renderer-owned functions, images
and application style references require a concrete host format and a policy
for unavailable resources. Defer a codec until a host supplies an example and
a round-trip contract.
