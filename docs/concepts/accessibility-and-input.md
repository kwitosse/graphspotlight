# Accessibility and input

GraphSpotlight offers keyboard, focus and touch helpers and an optional companion list for a Canvas graph. Use them with your own semantic controls, because Canvas does not expose nodes and edges to screen readers by itself.

GraphSpotlight's first renderer is Canvas 2D. Treat accessibility as part of the surrounding product UI, not something the Canvas can solve alone.

## What the SDK and your app handle

The [reusable exploration helpers](reusable-exploration.md) provide source-aware
search and an optional semantic companion list with independent focus/selection,
hidden-result explanations and status announcements. Applications still own
screen-reader validation and their surrounding product UI.

GraphSpotlight currently provides:

- renderer picking for graph targets
- pure hover, selection, drag, pan/zoom, click, lasso, context-menu, and tooltip
  helpers
- shared opt-in keyboard and focus helpers with editable-target protection
- a shared Vanilla/React pointer controller with graph/page touch ownership,
  anchored two-finger pinch, single-touch pan/drag and callback-only long press
- app-owned vanilla examples that wire DOM events to those helpers
- status/menu/tooltip DOM in examples where the UI belongs outside the renderer

Applications currently own:

- graph container labels
- keyboard listener wiring
- screen-reader-friendly summaries or details panels
- menu and tooltip DOM
- focus management and announcements
- choosing graph-owned versus page-owned touch and verifying the policy on
  physical devices used by the application

## Canvas limitations

A rendered graph can be visible and interactive without being fully accessible
to screen readers. If graph items are important for non-pointer workflows,
provide companion DOM such as:

- a node or edge list
- selected item details
- an inspect panel
- search results
- command buttons for fit, clear selection, and inspect
- a status region for interaction feedback

## Keyboard and focus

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
but there is no general semantic node/edge tree or screen-reader certification.
Applications remain responsible for custom editors, shadow-DOM event policy,
companion views and appropriate keyboard ordering.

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
renderer pick results. Applications render the actual UI.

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

Editing handles are small. Opt into [a larger touch area](../guides/editing.md#touch-and-controls-without-a-pointer)
for fingers and offer native controls for actions that need a modifier key.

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

Future minimap work should provide an accessible label and should not be the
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
