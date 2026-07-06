# Performance Examples

Performance examples are smoke checks for larger graph scenarios. They are not
benchmark suites and should not be used as performance guarantees.

Run from `graph-library/`:

```bash
pnpm examples:build:performance-medium
```

## Medium Graph

`medium-graph` renders a deterministic fixture with 180 nodes and 290 edges,
runs the force layout once, fits the result into view, and supports
click-to-highlight. It is meant to catch obvious renderer, layout, and
interaction regressions while staying small enough for routine example builds.
