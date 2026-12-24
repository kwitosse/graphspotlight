import type {
  GraphLayout,
  LayoutInput,
  LayoutRunContext,
  LayoutResult,
  ObstacleRouterOptions,
  ObstacleRoutingDiagnostics
} from '@graphspotlight/layouts'
import {
  createLayoutAbortError,
  freezeLayoutGeometrySnapshot,
  resolveObstacleRouterOptions
} from '@graphspotlight/layouts/runtime'
import type {
  LabelPlacementOptions,
  LabelPlacementReport,
  RenderSnapshot
} from '@graphspotlight/renderer'

import type { ArtifactRepairKernel } from './artifact-repair-kernel.js'

// Kept after loading, so later instances run without waiting for import().
let loaded: typeof import('./artifact-repair-kernel.js') | undefined

export interface LocalArtifactRepairOptions {
  readonly routing?: ObstacleRouterOptions
  readonly labels?: LabelPlacementOptions
}
export interface LocalArtifactRepairReport {
  readonly reusedLabelIds: readonly string[]
  readonly referenceZoom: 1
  readonly routing: ObstacleRoutingDiagnostics | null
  readonly labels: LabelPlacementReport
  /** These use normal renderer fallbacks; they are not obstacle-safe success. */
  readonly fallbackEdgeKeys: readonly string[]
  readonly fallbackLabelIds: readonly string[]
}

/** Engine-bound, explicit position-free stage. The router loads on first use. */
export class LocalArtifactRepair<
  N = unknown,
  E = unknown
> implements GraphLayout<N, E> {
  readonly name = 'local-artifact-repair'
  readonly capabilities = Object.freeze({
    nodeGeometry: 'required' as const,
    edgeRoutes: true,
    labelPlacements: true,
    abortSignal: true
  })
  private readonly routing: ObstacleRouterOptions
  private readonly labels: LabelPlacementOptions
  private kernel: ArtifactRepairKernel<N, E> | null = null
  private generation = 0
  constructor(
    private readonly snapshot: () => RenderSnapshot<N, E>,
    options: LocalArtifactRepairOptions = {}
  ) {
    // Rejects invalid options here instead of on the first run.
    this.routing = resolveObstacleRouterOptions(options.routing)
    this.labels = Object.freeze({ ...options.labels })
  }
  getDiagnostics(): LocalArtifactRepairReport | null {
    return this.kernel?.report ?? null
  }
  async run(
    input: LayoutInput<N, E>,
    context: LayoutRunContext = {}
  ): Promise<LayoutResult> {
    const generation = ++this.generation
    const check = () => {
      if (context.signal?.aborted || generation !== this.generation)
        throw createLayoutAbortError(
          'Artifact repair was cancelled or superseded.',
          generation === this.generation ? 'cancelled' : 'superseded'
        )
    }
    check()
    if (
      context.output?.edgeRoutes === 'ignore' &&
      context.output.labelPlacements === 'ignore'
    )
      return Object.freeze({
        positions: Object.freeze([]),
        bounds: input.bounds
      })
    if (!context.geometry)
      throw new Error('Artifact repair requires current measured geometry.')
    const geometry = freezeLayoutGeometrySnapshot(context.geometry)
    // Read before loading, so the run sees the engine as it was when it started.
    const render = this.snapshot()
    if (this.kernel === null) {
      loaded ??= await import('./artifact-repair-kernel.js')
      this.kernel ??= new loaded.ArtifactRepairKernel(this.routing, this.labels)
      check()
    }
    return this.kernel.run({ input, context, geometry, render, check })
  }
}
