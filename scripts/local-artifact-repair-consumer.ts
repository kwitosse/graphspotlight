import { createGraphEngine } from '@graphspotlight/engine'
import { createLayoutPipeline } from '@graphspotlight/layouts'
import {
  CanvasGraphRenderer,
  createViewport,
  layoutLabelText,
  worldToScreen,
  type RenderLabel
} from '@graphspotlight/renderer'

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Public-package probe; the same compiled module runs in Node and Chromium. */
export async function runLocalArtifactRepairProbe(container?: HTMLElement) {
  if (container) await document.fonts.ready
  const renderer = container
    ? new CanvasGraphRenderer({
        pixelRatio: () => 1,
        labels: { mode: 'placement', pickable: true, maxPlacementMs: 1000 }
      })
    : undefined
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', label: 'LAY13', position: { x: 0, y: 0 } },
        { id: 'b', position: { x: 300, y: 0 } },
        { id: 'c', position: { x: 0, y: 300 } },
        { id: 'd', position: { x: 300, y: 300 } }
      ],
      edges: [
        { id: 'ab', source: 'a', target: 'b' },
        { id: 'cd', source: 'c', target: 'd' }
      ]
    },
    renderer,
    viewport: createViewport({
      width: 800,
      height: 600,
      center: { x: 150, y: 150 }
    })
  })
  if (container) engine.mount(container)
  const canvasContext = container
    ? document.createElement('canvas').getContext('2d')!
    : null
  let lastLabel: RenderLabel | undefined
  const labelSize = (label: RenderLabel) => {
    lastLabel = label
    if (!canvasContext) return { width: 44, height: 16 }
    canvasContext.font = `${label.style.fontWeight} ${label.style.fontSize}px ${label.style.fontFamily}`
    const layout = layoutLabelText(label.text, label.style, (text) =>
      canvasContext.measureText(text)
    )
    return { width: layout.width, height: layout.height }
  }
  const measure = () =>
    engine.setLayoutGeometry(
      engine.createLayoutGeometry({
        metricsRevision: 'reference-fonts-ready-1',
        measureLabels: labelSize
      })
    )
  const repair = engine.createLocalArtifactRepair({
    labels: { maxPlacementMs: 1000 }
  })
  const run = async () => {
    await engine.startLayout(repair, {
      output: { edgeRoutes: 'required', labelPlacements: 'required' }
    }).finished
    engine.render()
    return engine.getLayoutArtifacts()
  }
  measure()
  const camera = engine.getViewport()
  const first = await run()
  check(
    first.edgeRoutes?.length === 2 && first.labelPlacements?.length === 1,
    'Initial artifact publication'
  )
  const firstCenter = first.labelPlacements[0].center
  engine.store.addNode({ id: 'blocker', position: { x: 150, y: 0 } })
  measure()
  const inserted = await run()
  const insertedDiagnostics = repair.getDiagnostics()!
  check(
    insertedDiagnostics.routing?.edges.find((e) => e.key === 'ab')?.status ===
      'routed',
    'Nonincident insertion reroutes ab'
  )
  check(
    insertedDiagnostics.routing?.edges.find((e) => e.key === 'cd')?.status ===
      'reused',
    'Unrelated route reuse'
  )
  check(
    insertedDiagnostics.reusedLabelIds.includes('node:a:label'),
    'Validated label reuse'
  )
  check(
    same(inserted.labelPlacements![0].center, firstCenter),
    'Stable valid center'
  )
  engine.store.addNode({ id: 'label-blocker', position: firstCenter })
  measure()
  const repaired = await run()
  check(
    repaired.labelPlacements?.length === 1,
    'Blocked center gets replacement'
  )
  check(
    !same(repaired.labelPlacements[0].center, firstCenter),
    'Old center not reused through body'
  )
  check(same(engine.getViewport(), camera), 'Repair preserves camera')
  check(
    same(
      engine
        .snapshot()
        .nodes.slice(0, 4)
        .map((n) => n.position),
      [
        { x: 0, y: 0 },
        { x: 300, y: 0 },
        { x: 0, y: 300 },
        { x: 300, y: 300 }
      ]
    ),
    'Existing positions preserved'
  )
  const pipeline = createLayoutPipeline({
    positions: {
      layout: {
        name: 'preserve',
        run: () => ({ positions: [], bounds: engine.snapshot().bounds })
      }
    },
    routing: repair,
    labels: repair
  })
  await engine.startLayout(pipeline, {
    output: { edgeRoutes: 'required', labelPlacements: 'required' }
  }).finished
  engine.render()
  const accepted = engine.getLayoutArtifacts()
  check(accepted.labelPlacements?.length === 1, 'Pipeline label publication')
  const center = accepted.labelPlacements[0].center
  const point = worldToScreen(engine.getViewport(), center)
  const report = {
    firstCenter,
    finalCenter: center,
    labelPoint: point,
    provenance: accepted.provenance,
    sourceVersion: engine.snapshot().version,
    insertedDiagnostics,
    finalDiagnostics: repair.getDiagnostics(),
    cameraPreserved: same(engine.getViewport(), camera),
    existingPositions: engine
      .snapshot()
      .nodes.slice(0, 4)
      .map((n) => n.position)
  }
  if (!renderer || !container) {
    engine.destroy()
    return report
  }
  check(
    renderer.pickLabel(point)?.label.id === 'node:a:label',
    'Accepted label pick'
  )
  const ab = accepted.edgeRoutes!.find((route) => route.key === 'ab')!
  const segment = ab.points
    .slice(1)
    .map((p, i) => [ab.points[i], p] as const)
    .sort(
      ([a, b], [c, d]) =>
        Math.hypot(d.x - c.x, d.y - c.y) - Math.hypot(b.x - a.x, b.y - a.y)
    )[0]
  const routePoint = worldToScreen(engine.getViewport(), {
    x: (segment[0].x + segment[1].x) / 2,
    y: (segment[0].y + segment[1].y) / 2
  })
  const routePick = renderer.pick(routePoint)
  check(
    routePick?.type === 'edge' && routePick.edgeId === 'ab',
    'Accepted ab route pick'
  )
  const png = renderer.exportImage({
    scope: 'viewport',
    pixelRatio: 1,
    padding: 0
  })
  const svg = renderer.exportSvg({ scope: 'viewport', padding: 0 })
  const artifactCopy = JSON.stringify(accepted)
  check(
    JSON.stringify(engine.getLayoutArtifacts()) === artifactCopy,
    'Exports preserve accepted artifacts'
  )
  const measureBox = labelSize(lastLabel!)
  const baseline = layoutLabelText(lastLabel!.text, lastLabel!.style, (text) =>
    canvasContext!.measureText(text)
  ).lines[0].baseline
  return {
    ...report,
    routePoint,
    png,
    svg,
    measureBox,
    baseline,
    acceptedRoute: ab,
    routePick: { type: routePick.type, edgeId: routePick.edgeId },
    canvasDataUrl: container.querySelector('canvas')!.toDataURL('image/png')
  }
}
