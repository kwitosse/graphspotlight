---
title: 'Accessible Graphs: Keyboard, Touch, Screen Reader'
description: What the graph components offer for keyboard, touch and screen readers, and what your app needs to add.
---

# Accessibility and input

The React, Vue, Svelte and Angular components contain a hidden list of the nodes and edges, so people can reach, select and move graph items with the keyboard and find them with a screen reader. Details, commands and other controls belong to your app.

GraphSpotlight's first renderer is Canvas 2D. Treat accessibility as part of the surrounding product UI, not something the Canvas can solve alone.

## Built-in item list

A graph component has one tab stop. It is a list box that takes no space on the
page. The focused item gets the focus ring on the Canvas, and the camera pans
only if the item is out of view or under a panel, such as the minimap.

| Key                               | Action                                                                                                   |
| --------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Arrow keys                        | Next or previous item. Nodes come first, then edges.                                                     |
| Home, End, Page Up and Page Down  | First, last, or ten items back or forward                                                                |
| Letters and digits                | Next node whose name starts with what you type                                                           |
| Alt with Up or Down               | Next or previous connection of the node                                                                  |
| Alt with Right or Left            | Go with or against the direction of the edge: from a node to its edge, then to the node at the other end |
| Space                             | Add the item to the selection or remove it                                                               |
| Shift with Space                  | Select everything from the last selected item to this one                                                |
| Enter                             | Select only this item, or deselect it                                                                    |
| Shift with an arrow key           | Move a node by about 10 pixels, or the selection with `dragSelectedNodes`                                |
| Escape                            | Clear the selection                                                                                      |
| Shift+F10 or the context menu key | Open [your menu](../guides/explore.md#context-menu) for the item, if there is one                        |

Selecting calls `onSelectionChange`, as a click does. Open details from that
callback, because `onNodeClick` and `onNodeDragEnd` report pointer input only.
To save positions that change by keyboard, listen to the graph event
`node:position-updated`. `interactive` settings also apply: with
`selection: false` the items are readable but not selectable.

A focused node says how many connections it has. While you follow them, an edge
says its place, such as "Connection 2 of 3 of Orders". An edge without a
direction can be followed both ways. The other end is one key press away, however
many nodes the graph has.

If your app uses a letter as a shortcut, call `preventDefault()` in your handler.
The list then leaves that letter to you. Your handler has to run before the event
reaches the `document`, so attach it to an element around the graph.

### Names and translations

An item is named by its `label`, or by its ID without one. An edge adds the
names of its two nodes. A node in a [group](./nested-groups.md) also has a
description, such as "In group Checkout". The surrounding texts are English.
Replace them in the language of your app:

```tsx
<Graph
  graph={graph}
  ariaLabel="Dienste"
  itemList={{
    label: 'Dienste und Verbindungen',
    nodesLabel: 'Dienste',
    edgesLabel: 'Verbindungen',
    instructions:
      'Pfeiltasten wechseln den Eintrag, die Leertaste wählt ihn aus.',
    itemLabel: (item) =>
      item.type === 'node'
        ? String(item.node.label)
        : `${item.source?.label} nutzt ${item.target?.label}`,
    groupDescription: ({ label, isClosed, nodeCount }) =>
      isClosed
        ? `Geschlossene Gruppe, ${nodeCount} Dienste`
        : `Teil von ${label}`,
    connectionDescription: ({ label, position, count, missing }) =>
      position
        ? `Verbindung ${position} von ${count} von ${label}`
        : missing
          ? `${label} hat keine ${missing === 'out' ? 'ausgehende' : 'eingehende'} Verbindung`
          : `Verbindungen: ${count}`
  }}
/>
```

With your own `itemLabel` and no `groupDescription` or `connectionDescription`,
groups or connections are not described.
Keep this object outside the component or memoize it. Vue uses `:item-list`,
Svelte `itemList` and Angular `[itemList]`. In plain TypeScript, attach the list
yourself with `attachGraphItemList`.
<a href="/storybook/?path=/story/graph-item-list--use-the-keyboard" target="_self">Try the keyboard access</a>.

### Description

The graph also has a description of a few sentences: how much there is, the groups, the
most connected nodes, where most arrows point and the longest chain. It changes with
filters and groups. It is in English, so pass your own `text` when you translate the
list. See [describe the graph in words](../guides/explore.md#describe-the-graph-in-words).

```tsx
<Graph
  graph={graph}
  description={{ text: ({ nodeCount }) => `${nodeCount} Dienste` }}
/>
```

### Reading order

The list follows the order of your data. To read it as the picture looks, choose
an order that fits your layout:

| `order`     | Reads                                              | Fits                   |
| ----------- | -------------------------------------------------- | ---------------------- |
| `'data'`    | nodes and edges as in the graph data (default)     | data in a useful order |
| `'rows'`    | from top to bottom, each row from left to right    | top-to-bottom layouts  |
| `'columns'` | from left to right, each column from top to bottom | left-to-right layouts  |
| a function  | your own order, like the function for `Array.sort` | names, dates, priority |

```tsx
<Graph graph={graph} itemList={{ order: 'columns' }} />
```

Edges follow their first node, then their second one. Nodes whose centers are at
most 20 graph units apart share a row or column. When nodes move, the list is
sorted again and the focused item stays the same. Keep a function outside the
component or memoize it, because a new one sorts the list again.

### Turn it off

Pass `itemList={false}` if your app already offers keyboard access to the graph
items or binds the same keys. The component is then an image without a tab stop.
In React, an explicit `role="img"` does the same. In React and Vue, add
`tabIndex={0}` or `tabindex="0"` if your keys work while the graph has the focus.
In React, a graph with `onContextMenu` stays a tab stop for Shift+F10.

### Limits

- At most 100 items are in the page at once, so that large graphs stay fast.
  Arrow keys reach all of them, but reading without the arrow keys stops at
  these 100. Add the [companion list](./graph-companion.md) with search.
- On Windows and Linux, browsers go back and forward with Alt and an arrow key.
  While the list has the focus, these keys follow connections instead.
- HTML node cards are read in addition to the list. Turn off one of the two.
- Checked with the keyboard and the accessibility tree in Chromium. Not checked
  with a screen reader.

## Move nodes without dragging

Some people cannot hold a button down while they move the pointer. If positions
matter in your app, turn on `showMove` in the zoom buttons:

```tsx
<Graph graph={graph}>
  <GraphControls showMove />
</Graph>
```

People select a node, press the button and click the new place. Several selected
nodes move together and keep their arrangement. Until the click, panning and zooming
still work, and Escape stops. While the button has the focus, arrow keys move the
nodes by about 10 pixels, and a screen reader hears the distance. A closed group
cannot move this way.

Vue uses `show-move`, Svelte `showMove` and Angular `[showMove]="true"`. In plain
TypeScript, pass `showMove: true` to `attachGraphControls`. Translate the texts with
`move`, `moveHint` and `moved` in `labels`. The button changes positions like the
keyboard does: listen to `node:position-updated` to save them, because `onNodeDragEnd`
reports dragging only. Leave the button out if your graph has `drag: false`.
<a href="/storybook/?path=/story/react-building-blocks--move-without-dragging" target="_self">Try to move a node with two clicks</a>.

## What the SDK and your app handle

The [reusable exploration helpers](reusable-exploration.md) provide source-aware
search and an optional visible companion list with independent focus/selection,
hidden-result explanations and status announcements. Applications still own
screen-reader validation and their surrounding product UI.

GraphSpotlight currently provides:

- the built-in item list above
- renderer picking for graph targets
- pure hover, selection, drag, pan/zoom, click, lasso, context-menu, and tooltip
  helpers
- shared opt-in keyboard and focus helpers with editable-target protection
- a shared Vanilla/React pointer controller with graph/page touch ownership,
  anchored two-finger pinch, single-touch pan/drag and callback-only long press
- app-owned vanilla examples that wire DOM events to those helpers
- status/menu/tooltip DOM in examples where the UI belongs outside the renderer

Applications currently own:

- graph and item labels
- additional keyboard shortcuts
- screen-reader-friendly summaries or details panels
- menu and tooltip DOM
- focus management and announcements
- choosing graph-owned versus page-owned touch and verifying the policy on
  physical devices used by the application

## Canvas limitations

The item list names nodes and edges. It does not convey their arrangement or
your business data. For non-pointer workflows, provide companion DOM such as:

- selected item details
- an inspect panel
- search results
- command buttons for fit, clear selection, and inspect
- a status region for interaction feedback

## Keyboard and focus

The browser draws its focus ring around the graph for people who use the keyboard.
It stays away after a mouse press until the next key press. Your own `outline`
in CSS is kept.

Keyboard behavior is available through opt-in helpers. Focus, selection, hover,
highlight, and drag remain separate states:

- focus is the current keyboard or programmatic item target
- selection is the user's selected item set
- hover is a transient pointer target
- highlight is visual emphasis
- drag is an active pointer gesture

Default shortcuts should be disableable and should ignore text inputs and other
editable DOM by default.

Shared focus and keyboard helpers now live in `@graphspotlight/interactions`. The
vanilla interaction and React callbacks examples demonstrate opt-in shortcuts,
node/edge focus and editable-target protection using the same example adapter.
Graph-container DOM focus and the current graph item remain separate. Arrows
change item focus, Space changes selection, Enter fits focus, `f` fits selection,
Escape clears selection, Shift+Escape clears focus, and Tab leaves the surface.
The navigation filter limits candidate IDs; it does not hide graph data.

These workflows have Chromium coverage. A live status output describes focus,
but there is no screen-reader certification.
Applications remain responsible for custom editors, shadow-DOM event policy,
companion views and appropriate keyboard ordering.
[Accessibility and WCAG 2.2 AA](./wcag.md) lists what is tested and what is missing.

### Follow visible positions with the arrow keys

In the <a href="/storybook/?path=/story/spatial-node-navigation--explore-by-position" target="_self">spatial node navigation recipe</a>, activate **Spatial navigation** and press Right from Hub. Cache receives the Canvas focus ring and the native companion names it. Space toggles selection separately. Tab leaves the graph and Escape returns DOM focus to the mode button. Reset restores the original positions, filter, focus and selection.

Use this mode when the task names a position, such as “the service immediately to the right of Hub.” The example reaches Cache in one arrow press even though Hub has no edge to Cache. For a known name, an edge or a hidden item, the companion offers search and named controls. Following a connection requires its endpoints. The recipe leaves the companion and the SDK's ordered keyboard bindings available to their existing callers.

Each press reads the current rendered positions. Candidates must be visible in the rendered view, have positive opacity and have their centers on screen. The recipe uses the nearest center within 45 degrees of the requested axis, then the smaller sideways offset and finally stable ID to break ties. A boundary keeps focus in place. When a filter hides the focused node, the companion immediately reconciles graph focus. In this example, hiding focused Cache moves focus to Intake, so the next arrow starts there. If no visible candidate has focus, the next arrow focuses the first visible candidate when one is available. Press again to move from that node. Browser tests cover focus, names, selection and text editing. Screen-reader speech and mode switching need a separate check on a named assistive-technology/browser combination.

## Motion and accessibility

Use movement to explain a change the visitor can identify, such as a new layout
or active traffic on a directed relationship. Keep selection, focus, hover and
activity available as static states. A source activity list and directional
arrows give visitors the same relationships when flow is paused. Canvas color
transitions can finish immediately while preserving the selection and its final
appearance. [Directed activity flow](./edge-flow.md) and [native color transitions](./styling.md#optional-native-color-transitions)

Browser Reduced Motion settles the supported transitions and stops flow. Use the
same controls and final graph state in both modes. Visibility changes stop flow
frame demand. An app that retains a graph behind an inactive route or an
app-owned panel can pause it there, and can cancel its own layout animation
when replacing that view. Layout updates, new user input and unmount use the
existing cancellation and cleanup paths. PNG and SVG capture one static state.
[Layout and camera animation](./layout-animation.md)

WCAG 2.2 criterion 2.3.3, Animation from Interactions, is Level AAA. Test the
host's controls with browser Reduced Motion and with any app-specific motion
setting. [W3C guidance for Animation from Interactions](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html)

## Context menus and tooltips

`@graphspotlight/interactions` creates context-menu and tooltip intent payloads from
renderer pick results. Applications render the actual UI. The optional
[built-in tooltip](./interactions.md#tooltips) also appears for the item focused in
the built-in item list. Touch and screen reader users do not
get it, so show important details elsewhere too, for example in a detail panel.

Use semantic DOM where helpful:

- `role="menu"` for app-owned context menus
- `role="menuitem"` for menu actions
- `role="tooltip"` for tooltip surfaces

Keep async loading, dismissal, focus management, and error states in the
application layer.

## Touch

Applications decide whether a graph surface owns page scroll, one-finger pan,
node drag, long press, and pinch zoom. Examples may use `touch-action: none`
when the graph intentionally owns the gesture surface. [Touch ownership](./interactions.md)

A tap or a long press does not need to be exact: it selects a small node up to
about 20 CSS pixels away, and an edge needs less aim too. A finger may move twice
as far as the mouse, 8 pixels by default, before the tap becomes a drag. To drag a
small node, start on the node itself. Beside it, the graph moves.

Editing handles are small. Opt into [a larger touch area](../guides/editing.md#touch-and-controls-without-a-pointer)
for fingers and offer native controls for actions that need a modifier key. With
[`createHandleKeys`](../guides/editing.md#handles-by-keyboard), the handles also work
by keyboard.

## Check the editor on a device

Automated tests cover Chromium with synthetic touch events, DOM names, focus and
keyboard activation. They do not show how a finger, a trackpad, or a screen
reader behaves. Run these tasks in the [edge editing example](../../vanilla/edge-editing/index.html)
and record the device, operating system, browser and assistive technology with
their versions, plus what you saw or heard.

| Check                       | Task                                                                                           | Expected                                                                                   |
| --------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Finger, iOS and Android     | Select a connection, drag its orange end to another port, then undo.                           | The handle is easy to hit, the page does not scroll, and one undo restores the edge.       |
| Finger, iOS and Android     | Resize a node, add a bend, double-tap the bend, then double-tap a node to rename it.           | Each action happens once. The browser does not zoom, and the keyboard opens for the name.  |
| Finger, iOS and Android     | Drag **Switch** onto the diagram. Pinch and pan the diagram.                                   | One node is added. Pinch zooms the graph around the fingers without selecting anything.    |
| Trackpad                    | Pinch and scroll with two fingers over the graph, then outside it.                             | The graph zooms over its surface and the page keeps its own scroll elsewhere.              |
| VoiceOver, TalkBack or NVDA | Select a connection in the list, activate **Delete connection**, then **Undo**.                | Name, pressed state, deletion and undo are announced, and focus stays in a useful place.   |
| VoiceOver, TalkBack or NVDA | Enter the diagram group, then leave it.                                                        | The group name and instructions are read, and normal reading resumes outside.              |
| VoiceOver or TalkBack       | Activate **Switch** in the palette with a double-tap.                                          | A node is added. If the status says nothing changed, report the screen reader and browser. |
| Hardware keyboard on tablet | Reach the list with Tab, press Space, then use **Delete connection** and the undo key binding. | Focus stays visible and the same row is selected.                                          |

## Minimap

Give a minimap an accessible label and do not make it the
only way to navigate the graph. Keyboard and screen-reader alternatives should
exist through app-owned controls or companion UI.

## Checklist for new interactions

Before adding a new interaction feature, check:

- Can pointer-only behavior be avoided or documented?
- Does the feature preserve separate hover, selection, focus, highlight, and
  drag state?
- Is the DOM or framework UI app-owned when semantics matter?
- Can applications disable or customize keyboard behavior?
- Are Canvas limitations described honestly?
