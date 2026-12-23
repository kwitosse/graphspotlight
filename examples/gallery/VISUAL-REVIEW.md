# Visual demo hill climb

> Historical evidence. Measurements apply to the stated revision and test environment.

Baseline `a6ed4eb54f14ab27f5ecc05137554034ed068877`, clean `hillclimb/visual` before the capture-only changes. Scope is the gallery and the Vanilla Visual Recipes and Waterpipe demos. The private SDK backlog covers visual acceptance, edge and motion checks, and demo shell coverage in issues #17, #19, and #8. Earlier work in PRs #37, #38, #39, #41, and #43 established the existing responsive shell, edge DPR checks, motion guidance, screenshot matrix, and recipe URL. Use the checked-in gallery previews for graph framing and the existing matrix for cross-scene typography and state comparisons.

## Fixed acceptance rubric

Each criterion earns one pass only when the named checks hold across the relevant profiles. Score the unchanged baseline and each retained change against the same rows. Desktop is 1440 × 900 at DPR 1, mobile is 390 × 844 at DPR 2. Use fresh light and dark contexts, reduced motion and the actual built example routes. Also run the narrow interaction check at 320 px. Target twice the baseline pass count when the denominator allows, with no criterion regressing.

| ID  | Dimension      | Acceptance                                                                                                                                                       |
| --- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| H1  | Hierarchy      | The initial Visual Recipes and Waterpipe graphs each have at least 300 CSS px of vertical plotting area.                                                         | Pass | Pass |
| H2  | Hierarchy      | Visual Recipes exposes the recipe, density and Fit controls fully within the first 390 × 844 viewport.                                                           | Pass | Pass |
| L1  | Legibility     | The keyboard-accessible service reader displays the full label of service 3 in Long labels.                                                                      | Pass | Pass |
| L2  | Legibility     | Zooming the dense directed scene visibly enlarges the rendered graph; horizontal arrowheads and several service names remain distinguishable in the center crop. | Miss | Pass |
| C1  | Consistency    | The Visual Recipes category roles stay stable across both appearances and all three recipes, including the explicit missing/unknown category.                    | Pass | Pass |
| C2  | Consistency    | Waterpipe follows site appearance in both the HTML shell and the painted graph.                                                                                  | Miss | Pass |
| K1  | Contrast       | Normal and dimmed Visual Recipes label text has at least 4.5:1 contrast against the respective canvas palette in both appearances.                               | Miss | Pass |
| K2  | Contrast       | Waterpipe liquid has at least 3:1 contrast against the empty track in both appearances.                                                                          | Miss | Pass |
| S1  | State clarity  | Visual Recipes shows selection and keyboard focus simultaneously with a thick solid ring and dashed outline, plus a textual selection name.                      | Pass | Pass |
| S2  | State clarity  | In Waterpipe, the selected link is identifiable without color by its colocated Details action and its current link name in the controls.                         | Pass | Pass |
| R1  | Responsive use | Visual Recipes supports keyboard zoom in, zoom out, and Fit, with immediate viewport responses under reduced motion.                                             | Miss | Pass |
| R2  | Responsive use | No horizontal page overflow at 320 px. The recipe and Waterpipe zoom/Fit controls have at least 44 CSS px targets and can restore overview after an interaction. | Miss | Pass |

## Experiments

1. Put the primary recipe and camera controls at the top edge of the graph, with settings and service inspection separate. Compare first-screen visibility, keyboard zoom and density changes.
2. Tune the opt-in recipe's label and edge roles. Compare overview and zoomed dense states and quantify contrast including dimmed labels.
3. Test a theme-aware Waterpipe appearance and a recoverable camera on narrow screens. Compare fill and track, real edge picking, link details and PNG export.

Build the demos with `pnpm examples:build` and serve `dist/examples` on a worktree-specific loopback port. Run `tests/e2e/visual-review-matrix.spec.ts` with `GRAPHORA_BASE_URL`. The runner writes a PNG and attaches its SHA-256, browser version, DPR, viewport and canvas geometry per scene. The gallery reference shots and the graph previews use built application data.

## Baseline observations

Chromium matrix captured all 36 scenes from the unchanged built examples. Baseline passes H1, H2, L1, C1, S1 and S2 (6/12). Dense zoom at 390 px showed repeated “Ser / vi…” rather than distinguishable labels. Waterpipe painted its light frame in both schemes; fill to empty track was 2.99:1. Dimmed recipe labels were 4.10:1 on light and 4.18:1 on dark. Neither example exposed zoom buttons, and Waterpipe omitted a Fit control.

Iteration 1 retained. The recipe, scene and camera stay above the plot, with a 44 px minimum camera target. In the 390 px light overview the plotting area remains 354 CSS px tall. At 320 px, keyboard Enter/Space and touch taps changed the Canvas and recovered the fitted overview with reduced motion. The two previous recipe workflows and eight overview/selection screenshots passed (11 Chromium checks).

Iteration 2 retained (`e07f3b7`). The dense fixture reserves a label lane under every third row and spaces the representative labels over five columns. The selected screenshot shows full service names and horizontal arrowheads in the mobile zoom crop. The painted-text check observed at least three complete names in the center at 390 px. Dimmed text now measures 6.47:1 in light and 8.07:1 in dark. The initial regression run used an exact selector for a wrapped native label and timed out. Matching the visible label then verified that live theme changes repaint dimmed labels while retaining their connection text.

Iteration 3 retained (`06d5864`, with a stable slider name in `a3601a3`). The Waterpipe track and liquid reach 4.29:1 in light and 6.47:1 in dark. The capacity key, percentage badges and selected-link action use the same roles on both palettes. Local browser checks exercised selecting pipes, changing percentages, zooming and fitting with touch and keyboard, opening and dismissing details, dragging, and comparing the PNG byte-for-byte with the visible Canvas. Both refreshed gallery images come from the unchanged preview capture script and the candidate demos.

## Result

Candidate `a3601a33cda6a402d63a46054d9d6c5c3561a8da` satisfies **12/12** fixed criteria, up from **6/12** at `a6ed4eb`. The three experiments each earned additional criteria, so the next change can start from this matrix if real-device testing identifies a gap. The two demos own the new styles, fixture geometry and controls.

- [Dense recipe zoom in mobile light](evidence/visual-hillclimb/recipes-mobile.webp)
- [Dense recipe overview in desktop dark](evidence/visual-hillclimb/recipes-desktop.webp)
- [Selected Waterpipe link in mobile dark](evidence/visual-hillclimb/waterpipe-mobile.webp)
- [Waterpipe wheel zoom in desktop light](evidence/visual-hillclimb/waterpipe-desktop.webp)
- [Filtered Waterpipe card in the mobile gallery](evidence/visual-hillclimb/gallery-mobile.webp)

The comparison sheets crop the first viewport from the paired Chromium captures. The local portable archive keeps all 40 original PNGs per revision, their capture metadata and SHA-256 hashes, and the MIT and bundled third-party notices. Run the matrix on the built examples and preserve outputs separately with:

```sh
GRAPHORA_BASE_URL=http://127.0.0.1:4387 pnpm exec playwright test \
  tests/e2e/visual-review-matrix.spec.ts --workers=2 --output=test-results/visual-review
```

## Verification

- Chromium passed all 40 candidate matrix cases, 14 focused interaction cases, and four assembled-site browser checks. The assembled-site checks covered gallery links and filters, preview loading and fallback, and Waterpipe's native back-forward cache restore.
- After initial browser startup timeouts, Firefox and WebKit each passed the dense-label and live Waterpipe theme/camera checks.
- Axe-core found zero WCAG AA violations in the two demos at 320 px in either theme. Touch and reduced motion were browser-emulated. Physical devices and screen readers remain open.
- `pnpm build`, `pnpm typecheck` (54 example projects), `pnpm lint`, `pnpm format`, and `pnpm site:check` passed. The isolated documentation consumer installed from 43 packed artifacts offline and checked the installed public exports on clean revision `5eec0c7`.
- The first `pnpm test --maxWorkers=2 --minWorkers=1` run passed 2,649 of 2,665 tests. All 16 affected cases passed in focused reruns with a canonical macOS temp path, a longer host timeout, or after the isolated consumer's SDK rebuild had completed.

If portrait devices expose a reach problem, test moving the service data disclosure next to the selection summary. Measure the tap path, focus order, and retention of at least 300 CSS px of graph height before accepting that change.
