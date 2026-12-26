import type { Point } from '@graphspotlight/core'
import {
  ObstacleRouter,
  type LayoutGeometrySnapshot,
  type LayoutInput,
  type LayoutLabelPlacement,
  type LayoutPipelineContext,
  type LayoutResult,
  type LayoutRunContext,
  type ObstacleRouterOptions
} from '@graphspotlight/layouts'
import type {
  LabelPlacementOptions,
  LabelPlacementReport,
  RenderSnapshot
} from '@graphspotlight/renderer'
import { placeRenderLabels } from '@graphspotlight/renderer/internal'

import type { LocalArtifactRepairReport } from './local-artifact-repair.js'

export interface ArtifactRepairInput<N, E> {
  readonly input: LayoutInput<N, E>
  readonly context: LayoutRunContext
  readonly geometry: LayoutGeometrySnapshot
  readonly render: RenderSnapshot<N, E>
  /** Throws once the run is aborted or superseded. */
  readonly check: () => void
}

/**
 * Routing and label placement behind `LocalArtifactRepair`. Loaded on the first
 * run, so apps that never repair do not ship the router. Caches are revalidated
 * hints.
 */
export class ArtifactRepairKernel<N, E> {
  private readonly router: ObstacleRouter<N, E>
  private previous = new Map<string, { identity: string; center: Point }>()
  report: LocalArtifactRepairReport | null = null

  constructor(
    routing: ObstacleRouterOptions | undefined,
    private readonly labels: LabelPlacementOptions
  ) {
    this.router = new ObstacleRouter(routing)
  }

  async run({
    input,
    context,
    geometry,
    render,
    check
  }: ArtifactRepairInput<N, E>): Promise<LayoutResult> {
    const routesIgnored = context.output?.edgeRoutes === 'ignore'
    if (
      render.version !== input.version ||
      render.view?.id !== input.view?.id ||
      render.view?.version !== input.view?.version ||
      geometry.provenance.graphVersion !== input.version ||
      geometry.provenance.view?.id !== input.view?.id ||
      geometry.provenance.view?.version !== input.view?.version
    )
      throw new Error('Artifact repair input does not match its bound engine.')
    const inputNodes = new Map(input.nodes.map((node) => [node.key, node]))
    const inputEdges = new Map(input.edges.map((edge) => [edge.key, edge]))
    if (
      inputNodes.size !== input.nodes.length ||
      inputEdges.size !== input.edges.length ||
      render.nodes.length !== inputNodes.size ||
      render.edges.length !== inputEdges.size ||
      render.nodes.some((node) => inputNodes.get(node.key)?.id !== node.id) ||
      render.edges.some((edge) => {
        const candidate = inputEdges.get(edge.key)
        return (
          !candidate ||
          candidate.id !== edge.id ||
          candidate.sourceKey !== edge.sourceKey ||
          candidate.targetKey !== edge.targetKey
        )
      })
    )
      throw new Error(
        'Artifact repair requires the bound engine node and edge identities.'
      )
    const positions = new Map(
      input.nodes.map((node) => [node.key, node.position])
    )
    const bodies = new Map(geometry.nodes.map((node) => [node.key, node]))
    // Project pipeline candidate positions; never silently use live presentation positions.
    const nodes = render.nodes.map((node) => {
      const position = positions.get(node.key),
        body = bodies.get(node.key)
      if (!position || !body || body.id !== node.id)
        throw new Error('Complete positioned body geometry is required.')
      return {
        ...node,
        position,
        boundary: 'rectangle' as const,
        size: {
          width:
            body.size.width +
            2 * Math.max(body.padding.left, body.padding.right),
          height:
            body.size.height +
            2 * Math.max(body.padding.top, body.padding.bottom)
        }
      }
    })
    const routeResult: LayoutResult = routesIgnored
      ? { positions: [], bounds: input.bounds }
      : await this.router.run(input, { ...context, geometry })
    check()
    // Labels must inspect the same routes that survive this job. Pipeline route
    // candidates override live accepted routes, including explicit clearing.
    const stageRoutes = (context as Partial<LayoutPipelineContext>).edgeRoutes
    const update = routesIgnored ? stageRoutes : routeResult.edgeRoutes
    const routeMap =
      update !== undefined
        ? new Map(
            update.mode === 'replace'
              ? update.items.map((route) => [route.key, route.points])
              : []
          )
        : new Map(
            render.edges
              .filter((edge) => edge.route !== undefined)
              .map((edge) => [edge.key, edge.route!])
          )
    for (const [key, points] of routeMap) {
      const edge = inputEdges.get(key)
      const source = edge && positions.get(edge.sourceKey),
        target = edge && positions.get(edge.targetKey)
      if (
        !edge ||
        !source ||
        !target ||
        points.length < 2 ||
        points[0].x !== source.x ||
        points[0].y !== source.y ||
        points.at(-1)!.x !== target.x ||
        points.at(-1)!.y !== target.y
      )
        throw new Error(
          'Retained route endpoints do not match the label candidate.'
        )
    }
    if (context.output?.labelPlacements === 'ignore') {
      this.report = Object.freeze({
        reusedLabelIds: Object.freeze([]),
        referenceZoom: 1,
        routing: this.router.getDiagnostics(),
        labels: Object.freeze({
          placements: Object.freeze([]),
          checks: 0,
          exhausted: null
        }),
        fallbackEdgeKeys: Object.freeze(
          input.edges
            .filter((edge) => !routeMap.has(edge.key))
            .map((edge) => edge.key)
        ),
        fallbackLabelIds: Object.freeze(
          render.labels.map((label) => String(label.id))
        )
      })
      return routeResult
    }
    const measured = new Map(geometry.labels.map((label) => [label.id, label]))
    const identities = new Map<string, string>()
    const preferred = new Map<string, Point>()
    const labels = render.labels.map((label) => {
      const id = String(label.id),
        box = measured.get(id)
      if (
        !box ||
        box.ownerId !== label.ownerId ||
        box.ownerKey !== label.ownerKey ||
        box.ownerType !== label.ownerType
      )
        throw new Error('Complete current label geometry is required.')
      const edge =
        label.ownerType === 'edge' ? inputEdges.get(label.ownerKey)! : undefined
      const position =
        label.ownerType === 'node'
          ? positions.get(label.ownerKey)
          : [
              edge!.id,
              edge!.sourceKey,
              edge!.targetKey,
              positions.get(edge!.sourceKey),
              positions.get(edge!.targetKey)
            ]
      const identity = JSON.stringify([
        id,
        label.ownerId,
        label.ownerKey,
        label.ownerType,
        label.text,
        label.style,
        box,
        position,
        geometry.provenance.styleRevision,
        geometry.provenance.metricsRevision,
        input.view?.id
      ])
      identities.set(id, identity)
      const old = this.previous.get(id)
      if (old?.identity === identity) preferred.set(id, old.center)
      return { ...label, id, layoutCenter: undefined }
    })
    const world: RenderSnapshot<N, E> = {
      ...render,
      nodes,
      labels,
      displayDetail: undefined,
      viewport: {
        width: 1,
        height: 1,
        center: { x: 0.5, y: 0.5 },
        zoom: 1,
        minZoom: 1,
        maxZoom: 1
      },
      edges: render.edges.map((edge) => ({
        ...edge,
        sourcePoint: positions.get(edge.sourceKey)!,
        targetPoint: positions.get(edge.targetKey)!,
        route: routeMap.get(edge.key)
      }))
    }
    const report: LabelPlacementReport = placeRenderLabels(
      world,
      (label) => {
        const box = measured.get(String(label.id))!
        return {
          width:
            box.size.width + 2 * Math.max(box.padding.left, box.padding.right),
          height:
            box.size.height + 2 * Math.max(box.padding.top, box.padding.bottom)
        }
      },
      this.labels,
      { preferredCenters: preferred, clipToViewport: false }
    )
    check()
    const next = new Map<string, { identity: string; center: Point }>()
    const placements: LayoutLabelPlacement[] = []
    for (const placement of report.placements) {
      if (placement.status !== 'placed' || !placement.worldCenter) continue
      const id = String(placement.id),
        owner = measured.get(id)!
      next.set(id, {
        identity: identities.get(id)!,
        center: placement.worldCenter
      })
      placements.push(
        Object.freeze({
          id,
          ownerType: owner.ownerType,
          ownerId: owner.ownerId,
          ownerKey: owner.ownerKey,
          center: placement.worldCenter
        })
      )
    }
    this.previous = next
    this.report = Object.freeze({
      reusedLabelIds: Object.freeze(
        placements
          .filter((p) => {
            const old = preferred.get(p.id)
            return old?.x === p.center.x && old?.y === p.center.y
          })
          .map((p) => p.id)
      ),
      referenceZoom: 1,
      routing: routesIgnored ? null : this.router.getDiagnostics(),
      labels: report,
      fallbackEdgeKeys: Object.freeze(
        input.edges
          .filter((edge) => !routeMap.has(edge.key))
          .map((edge) => edge.key)
      ),
      fallbackLabelIds: Object.freeze(
        report.placements
          .filter((p) => p.status !== 'placed')
          .map((p) => String(p.id))
      )
    })
    return Object.freeze({
      positions: Object.freeze([]),
      bounds: input.bounds,
      provenance: geometry.provenance,
      edgeRoutes: routeResult.edgeRoutes,
      labelPlacements: Object.freeze({
        mode: 'replace' as const,
        items: Object.freeze(placements)
      })
    })
  }
}
