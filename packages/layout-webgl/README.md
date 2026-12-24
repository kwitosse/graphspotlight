# @graphspotlight/layout-webgl

Optional GPU force layout.
Same options and forces as `createForceLayout` from `@graphspotlight/layouts`,
solved with WebGL2 float render targets.

**Stability:** experimental. The API can change in any release.

```ts
import { createWebGLForceLayout } from '@graphspotlight/layout-webgl'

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

- @graphspotlight/core
- @graphspotlight/layouts
