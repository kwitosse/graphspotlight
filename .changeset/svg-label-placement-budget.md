---
'@graphspotlight/renderer': minor
---

Opt into SVG label placement diagnostics with
`exportSvg({ includeLabelPlacementBudget: true })`. When the final SVG
placement pass runs out of time or work and omits labels, the result
reports the limit and count in `labelPlacementBudget`. The default
result shape, SVG output and placement budgets stay the same.
