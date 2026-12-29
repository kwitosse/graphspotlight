---
title: 'Accessibility and WCAG 2.2 AA: What Is Tested'
description: GraphSpotlight measured against WCAG 2.2 AA. See which criteria are tested, which your app must cover and which gaps are known.
---

# Accessibility and WCAG 2.2 AA

This page compares GraphSpotlight with the Web Content Accessibility Guidelines
(WCAG) 2.2, levels A and AA. It is a self-assessment of the graph components and
their controls. A library cannot conform on its own: your page has to, and it
contains more than the graph.

**In short:** the graph can be read and used with a keyboard, and the automated
checks find no problem. Some criteria are only partly met, for example in the graph
editor. Nobody has tested it with a real screen reader.

## How we tested

- **Automated rules:** axe-core with all its WCAG 2.0 to 2.2 A and AA rules, in the light and dark theme.
  It covers the [item list](./accessibility-and-input.md#built-in-item-list),
  zoom buttons, minimap, groups, timeline, companion list, table, version changes, notes, questions, pattern search, search, filter, details and
  context menu in React.
- **Keyboard:** browser tests that use only key presses to find a node by its name,
  follow its connections, select and move one or several nodes, zoom, open and close
  a group, search, filter, open the context menu, export and leave the graph again.
- **Contrast:** unit tests that calculate the contrast of the built-in colors.

All of this ran in Chromium. **Not tested:** VoiceOver, NVDA, TalkBack or JAWS, real
phones, voice control, screen magnifiers and forced colors. Automated rules find
only part of all problems. [You can help with a device check](https://github.com/kwitosse/graphspotlight/issues/384).

## Results

"Covered" means that our tests check it in the built-in parts. Criteria that a graph
does not affect, such as captions or page titles, are left out.

| Criterion                        | Level | Result       | Details                                                                                                                                                                            |
| -------------------------------- | ----- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.1.1 Non-text Content           | A     | Covered      | The graph has a name, and each node and edge has one in the item list. You supply the names                                                                                        |
| 1.3.1 Info and Relationships     | A     | Partly       | The list names both ends of an edge, the connections of a node and its group. A text names groups, hubs, direction and the longest chain, but not the whole arrangement            |
| 1.4.1 Use of Color               | A     | Your app     | Selection also changes line width and font weight. If your colors carry meaning, add a text or shape                                                                               |
| 1.4.3 Contrast (Minimum)         | AA    | Covered      | Labels of both built-in themes have at least 4.5:1. Check your own colors                                                                                                          |
| 1.4.10 Reflow                    | AA    | Your app     | WCAG exempts content that needs two dimensions, such as a diagram. The page around it is not exempt                                                                                |
| 1.4.11 Non-text Contrast         | AA    | Covered      | Nodes and edges of both built-in themes have at least 3:1, focus and selection 4.5:1                                                                                               |
| 1.4.13 Content on Hover or Focus | AA    | Covered      | The optional tooltip stays open while the pointer is on it, and Escape closes it                                                                                                   |
| 2.1.1 Keyboard                   | A     | Covered      | Keys select items one by one or as a range. For the handles of the graph editor, add `createHandleKeys`. The titles of [lane tables](../guides/lane-tables.md) have their own keys |
| 2.1.2 No Keyboard Trap           | A     | Covered      | Tab leaves the item list, the controls and the minimap                                                                                                                             |
| 2.2.2 Pause, Stop, Hide          | A     | Your app     | Moving edges stop with reduced motion. Offer a pause button if you use them                                                                                                        |
| 2.4.7 Focus Visible              | AA    | Covered      | The focused node or edge gets a ring. Buttons keep the focus style of your page                                                                                                    |
| 2.4.11 Focus Not Obscured        | AA    | Covered      | The view moves to a focused item that is outside of it or under a minimap, buttons or a panel                                                                                      |
| 2.5.1 Pointer Gestures           | A     | With buttons | Add `GraphControls`, so that nobody has to pinch                                                                                                                                   |
| 2.5.3 Label in Name              | A     | Covered      | Found by the automated rules. The button of a closed group or branch also says how many nodes it hides                                                                             |
| 2.5.7 Dragging Movements         | AA    | With buttons | A click on the minimap moves the view. To move nodes, add `showMove` to `GraphControls`. Keys move the handles of the editor                                                       |
| 2.5.8 Target Size (Minimum)      | AA    | Partly       | Covered for the buttons and the timeline. Nodes can get smaller than 24 pixels when zoomed out                                                                                     |
| 4.1.2 Name, Role, Value          | A     | Covered      | Found by the automated rules and in the accessibility tree of Chromium                                                                                                             |
| 4.1.3 Status Messages            | AA    | Partly       | Moves by keyboard, search results and `GraphLoading` are announced as status. Not checked with a screen reader                                                                     |

## Close the gaps in your app

- **Moving nodes:** if positions matter to your users, turn on
  [`showMove`](./accessibility-and-input.md#move-nodes-without-dragging) in
  `GraphControls`. If they do not, turn dragging off with `drag: false` in the
  `interactive` prop.
- **Arrangement:** the [built-in text](../guides/explore.md#describe-the-graph-in-words)
  knows numbers, groups and the main direction. Add what the picture means, with
  `text` or next to the graph.
- **Large graphs:** add the [companion list](./graph-companion.md) with search.
- **Graph editor:** add [`createHandleKeys`](../guides/editing.md#handles-by-keyboard), so
  that every handle works with keys.

[Accessibility and input](./accessibility-and-input.md) explains the keys, the texts
and how to translate them.
