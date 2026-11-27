# @graphora/layout-webgl

Optional GPU force layout (GAP-L13,
[ADR 0075](../../../product/decisions/0075-optional-gpu-force-layout.md)).
Same options and forces as `createForceLayout` from `@graphora/layouts`,
solved with WebGL2 float render targets.

```ts
import { createWebGLForceLayout } from '@graphora/layout-webgl'

const layout = createWebGLForceLayout({ iterations: 120, seed: 82 })
engine.applyLayoutResult(await layout.run(engine.snapshot()))
layout.getLastReport() // { backend: 'webgl' | 'cpu', fallbackReason?, timings }
```

- Results match the CPU layout within a tolerance (exact many-body sum, Jacobi
  force application) and repeat exactly on the same device.
- Without WebGL2 or float render targets, above `maxNodes`, after context loss
  or for non-finite output, the run uses `createForceLayout` unless
  `fallback: 'error'` is set.
- `signal` from the layout run context aborts between tick batches.
- Accessor profiles are not supported; use the CPU layout for those.

Measure on your hardware with `pnpm layout:gpu:benchmark -- --gpu` before
choosing it: on software GL the exact O(n²) pass is slower than the CPU solver.

Depends on:

- @graphora/core
- @graphora/layouts
