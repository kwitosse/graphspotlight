---
'@graphspotlight/engine': minor
---

Summarize collapsed group boundary edges from the original weighted edges.
Allow custom or suppressed aggregate labels and keep the visibility of
additional edge labels independent of the primary edge label.

### Breaking

`GraphViewAggregationError.field` now includes `'label'`. Add
`case 'label'` to exhaustive TypeScript handlers alongside `'key'` and
`'weight'`. A formatter failure rejects the candidate configuration
atomically and keeps the previously published view.
