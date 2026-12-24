---
title: Compare Graph Layouts Before Applying One
description: See how far nodes would move under different layouts before you change a graph that people already know.
---

# Compare a layout before applying it

The Layout Lab shows how far nodes move under different layouts before you
apply one. Use it when adding nodes to a graph that people already know.

Open the [Layout Lab](../../vanilla/layout-lab/index.html) and load the
neighbor batch. Start with **New nodes only** if you already know where to look
in the graph. Compare its zero movement of positioned nodes with the movement
reported by **Local neighborhood** and **Full relayout**. The lab uses the same
topology, start positions, measured bodies, seed, distance, and iteration budget
for all three candidates.

Use the [public Gateway neighbors link](../../vanilla/layout-lab/index.html?example=gateway-neighbors)
to open the committed **New nodes only** arrangement in a fresh browser session.
The link identifies a fixed sample and restores the same anchor and camera.

## Choose a layout for the task

| Task                                                           | Start with                                                                                                           |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Place an incoming batch around known services                  | New-node placement with existing positions held.                                                                     |
| Make room around one service                                   | Release its local neighbors explicitly. Start with a generous region, then tighten it once the card sizes are known. |
| Reorganize a whole relationship network                        | Full relayout. Clear any pins you want the solver to be able to move.                                                |
| Follow ranked dependencies from left to right or top to bottom | [Hierarchical layout](layouts.md) with an explicit rank direction.                                                   |
| Give evenly weighted items predictable positions               | Grid or circular layout. For rings around a root, use [radial layout](../concepts/structural-layouts.md).            |

The lab's horizontal and vertical controls constrain movement of **existing**
positions. They leave the two coordinates of new nodes open. Rank direction
belongs to the hierarchical solver and serves a different task.

## Start from a goal profile

**Start from a goal** sets the controls for a common task and explains what it
needs, what it gives up, and what the lab does not do for it. A profile only
changes the controls. Nothing moves until you compare and apply, and changing a
control by hand switches the profile back to **Custom settings**.

| Goal                  | Sets                                                       | Not supported here                                                   |
| --------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------- |
| Stable exploration    | New nodes only, anchor held                                | Moving existing nodes to relieve crowding; conflicts are reported    |
| Directed dependencies | Local neighborhood, vertical movement only, wider distance | Ranks from edge direction; use the [hierarchical layout](layouts.md) |
| Neighborhood          | Local neighborhood, anchor held, 360 × 360 region          | Growing the region or moving other nodes to make room                |
| Groups                | Nothing; the fixture has no group membership               | Group layouts; see the [local groups guide](local-groups.md)         |

## Why a button is unavailable

Every disabled lab action shows its reason below the controls and links it as
the button's description. **Apply** needs a finished preview. **Discard**
needs a running or shown preview and also cancels a comparison that is still
computing. **Load neighbors** is used once until **Reset example**. **Compare
and preview** waits while neighbors load, a comparison runs or positions are
applied. Applied positions are written in one step without animation, so
reduced motion needs no separate path.

## Load, pin, and preview

Choose a positioned anchor and check **Hold anchor in place**. In the local
mode, only one-hop neighbors and new nodes are eligible for movement. Existing
positions beyond that neighborhood are held. A local region describes world
coordinates and must contain the padded bodies it constrains. **Enlarge Cache
card** changes the measured dimensions, so the same region can become too
small after a style change.

**Compare and preview** calculates all three candidates and displays the patch
for the selected mode. The source positions remain at their committed values
until **Apply**. **Discard** drops the patch. A source or geometry change can
invalidate the preview, in which case the comparison must be run again. **Fit
graph** moves the camera explicitly and can fit the active preview.

These are the preview options used by the lab and its copied recipes:

```ts
const labPreviewOptions = {
  fitToView: false,
  measureNodes: { padding: 4 }
} as const
```

Pass them to `engine.startLayoutPreview(layout, labPreviewOptions)`, then wait
for `ready`. Call `apply()` on that handle to commit, or `discard()` to cancel
before commit. A consumer should handle rejections from both `ready` and
`finished`. See the [update controller](../concepts/layout-updates.md) for
neighbor-loading policy and [custom layouts](custom-layouts.md) for position
patches, measurement provenance, and cancellation.

The lab's **Code for these settings** disclosure includes the actual
solver composition and the comparison's source positions, pins, distance,
direction, region and card-size setting. Copy a Vanilla or React entry and
mount it in a container with an explicit height, following the
[Vanilla setup](../getting-started/vanilla.md) or
[React setup](../getting-started/react.md). Repository access and local packages
are required. Check the [project status](../project-status.md) for distribution.

## Choose and override a visual recipe

Open the [Graph Visual Recipes example](../../vanilla/visual-recipes/index.html)
and try its four scenes.

- **Compact network** maps service kind to fill and request rate to area.
- **Directed dependencies** uses equal-size nodes and arrowheads to show the
  dependency direction.
- **Detail cards** uses rounded bodies and wraps longer names. Read the
  complete label in **Service data** when the graph truncates it.

Contour, typography, and background are presentation choices. The example uses
a fixed categorical domain so scene changes and reordering preserve category
assignment. A missing kind means the field is absent. An unknown kind is a
value outside the fixed domain. They share the fallback style and remain
separately named in the service details.

The example composes the styles as `createVisualRecipe(profile, overrides)`.
The same public installation step appears in its source:

```ts
engine.setStyleRules(rules)
```

Use the recipe's returned rules, for example with
`{ edge: { strokeWidth: 3 } }` as the override. Reset by applying the original
recipe with its default options. An existing consumer can retain its own theme
and item overrides. See [data-driven styles](styling.md) and the
[scale contract](../concepts/style-scales.md).

### Give the graph a screen grid and cursor feedback

On a mouse-first device, the graph shows a grab cursor on empty space, a
pointer over a node or connection, and a grabbing cursor while the camera
moves. The example enables `attachGraphInput`'s `cursorFeedback` when the
primary pointer can hover precisely at mount time. The [stylesheet source](../../source/examples/vanilla/visual-recipes/src/style.css.html)
supplies the idle cursor and draws the 24-pixel dot grid on the host behind the
transparent Canvas. Copy that CSS with the [input binding](../../source/examples/vanilla/visual-recipes/src/main.ts.html).
The grid stays in screen coordinates as the camera pans and zooms.

Tab to the zoom and **Fit graph** buttons or tap them to change the view.
Open **Service data** to choose and select a service from native controls and
read its full label and values. These controls work independently of hover.

Print keeps the graph on a plain background. Under **Share this setup**,
**Download graph PNG** copies the Canvas viewport with its transparent
background. The host grid stays outside the file.

## Resolve a conflict or limit

- **No eligible nodes** means the selected policy releases nothing. Load new
  nodes, or choose a mode that explicitly releases existing nodes.
- **Card clearance or region conflict** identifies a blocked candidate. Try
  switching modes, enlarging the region or distance, shrinking a card, or
  explicitly releasing a pin you are allowed to move.
- **Verification limit** means the available budget did not prove the
  candidate complete. Use a smaller scope and inspect the reported constraints.
- **Off-screen nodes** can be brought into view with **Fit graph**. Panning and
  fitting affect presentation only.

The lab checks protected coordinates and body clearance with padding. Edge
routing and label collisions are separate stages. The
[measured layout guide](../concepts/measured-html-nodes.md) describes geometry
ownership for custom cards.
