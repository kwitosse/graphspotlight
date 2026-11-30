# Website and example gallery review

The assembled site opens at `/gallery/`. The documentation has its own home at `/docs/`. Both entries lead to the same runnable examples.

## Design decision

The [catalog-first concept](concept-catalog.webp) puts search and framework controls immediately below navigation. It works well for visitors who already know a feature name. The [selected concept](concept-live-map.webp) shows the running service map alongside one primary link to browse examples. The existing `#examples` entry takes returning visitors directly to the catalog. Both concepts were rendered locally using the existing SDK canvas and example captures.

## Registered comparisons

Each row pairs the same route, viewport, theme and interaction state. The left side shows base `7051898b9384f6b01b731dba05c39199d7b1d06f`. The right side shows the revised website. Chromium used CSS-pixel viewports at DPR 1 with reduced motion. The sheets scale the desktop screenshots for review.

| Viewport and appearance | Product home, library, card, selected demo | Source, running embed, docs home, docs index |
| ----------------------- | ------------------------------------------ | -------------------------------------------- |
| 1360 × 900, light       | [Browse](1360-light-browse.webp)           | [Learn](1360-light-learn.webp)               |
| 1360 × 900, dark        | [Browse](1360-dark-browse.webp)            | [Learn](1360-dark-learn.webp)                |
| 390 × 844, light        | [Browse](390-light-browse.webp)            | [Learn](390-light-learn.webp)                |
| 320 × 740, dark         | [Browse](320-dark-browse.webp)             | [Learn](320-dark-learn.webp)                 |

## Findings and verified flow

1. **Product home.** On a 390 px phone the canvas began 910 px down the page, below the 844 px viewport. The shorter introduction and compact navigation move it to 426 px. The existing dependency explorer, starter and sample investigation remain reachable.
2. **Example library.** Several sections separated the hero from search. The catalog now starts at 914 px instead of 5,604 px on the same phone, and at 679 px instead of 3,207 px on desktop. Recommendations are available in a disclosure. Search, feature and platform combinations retain their URL state.
3. **Example cards.** The previous desktop rows reserved a large text column for each graph. The new grid shows three actual previews side by side at 1360 px. On narrow screens the preview precedes the task and its actions. Examples without a captured image retain their text fallback.
4. **Running demo.** Opened the Vanilla Quick Start card via Enter and activated “Inspect Gateway → Orders”. The demo reported the selected edge. Its documentation bar provides the gallery return, playground, guide and source.
5. **Source.** Opened the revision-scoped source viewer through the demo's “Source” link. The viewer retains the example return, line anchors and raw file.
6. **Embedded guide.** Returned to the demo and followed “Guide”. Activated “Add Payments” inside the guide's actual iframe and observed “Payments added.” Navigated back to the standalone demo and used its Gallery link to return to `/gallery/#examples`.
7. **Documentation home.** At 320 px the former product-name heading extended 14 px beyond the viewport. The revised hero fits the viewport and links an existing starter capture directly to its runnable demo. The captured flow had zero page-level horizontal overflow at all four viewport/theme combinations.
8. **Documentation examples.** The visual gallery link previously followed four introductory list items and a paragraph. It is now the primary action above the framework index. Direct section links retain the existing section IDs.

The capture set uses the local private preview. Browser automation covered keyboard interaction, native history, normal and reduced motion, both appearances and loading failures. The review did not include physical phones, screen-reader speech output or Windows high-contrast mode. Graph painting, graph fixtures and picking belong to the separate renderer review.
