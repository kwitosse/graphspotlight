import {
  parseRawGraphJson,
  serializeRawGraph,
  snapshotToRawGraph,
  type RawGraph
} from '@graphspotlight/core'
import { createDiagramTools, createEditHistory } from '@graphspotlight/editing'
import {
  createGraphEngine,
  installGraphExtension,
  type AdditionalLabel
} from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  readAppNodeSize,
  exportGraphSvg,
  type AutomaticLabelOptions
} from '@graphspotlight/renderer'
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

function mount(
  host: HTMLElement,
  graph: RawGraph,
  labels?: AutomaticLabelOptions,
  dpr = 1,
  additionalLabels?: readonly AdditionalLabel[]
) {
  const renderer = new CanvasGraphRenderer({ labels, pixelRatio: () => dpr })
  const engine = createGraphEngine({ graph, renderer, additionalLabels })
  engine.mount(host)
  engine.resize({ width: 720, height: 400 })
  return { engine, renderer }
}

function resizeProbe(host: HTMLElement) {
  const { engine, renderer } = mount(host, {
    nodes: [
      {
        id: 'tile',
        position: { x: -160, y: 0 },
        attributes: {
          [GRAPHORA_NODE_SIZE_ATTRIBUTE]: { width: 200, height: 40 },
          portable: 'preserve'
        }
      },
      { id: 'measured', position: { x: 150, y: 0 } }
    ]
  })
  const history = createEditHistory(engine.store)
  try {
    engine.updateNodeMeasurements([{ id: 'measured', width: 200, height: 40 }])
    const config = { renderer, history, container: host }
    engine.setInteractionState({ selectedNodeIds: ['tile', 'measured'] })
    const defaultController = createDiagramTools(config)
    const defaultInstallation = installGraphExtension(engine, defaultController)
    try {
      engine.render()
      check(
        defaultController.getHandles().length === 0 &&
          !defaultController.resizeRectangle('tile', {
            width: 240,
            height: 60
          }),
        'Default must not opt in to app-owned rectangle resize'
      )
    } finally {
      defaultInstallation.dispose()
    }
    const modern = createDiagramTools({ ...config, rectangles: {} })
    const modernInstallation = installGraphExtension(engine, modern)
    let modernCorners: readonly (string | undefined)[]
    try {
      engine.render()
      modernCorners = modern.getHandles().map(({ corner }) => corner)
      check(
        JSON.stringify(modernCorners) === '["nw","ne","se","sw"]',
        'Expected four modern rectangle corners'
      )
    } finally {
      modernInstallation.dispose()
    }
    const tools = createDiagramTools({
      ...config,
      resizeRectangles: true
    })
    const installed = installGraphExtension(engine, tools)
    try {
      engine.render()
      const handles = tools
        .getHandles()
        .map(({ id, resizeHandle }) => [id, resizeHandle])
      check(
        JSON.stringify(handles) ===
          JSON.stringify(
            [
              'north-west',
              'north',
              'north-east',
              'east',
              'south-east',
              'south',
              'south-west',
              'west'
            ].map((name) => ['tile', name])
          ),
        'Expected eight app-owned rectangle handles: ' + JSON.stringify(handles)
      )
      const raw = () => serializeRawGraph(snapshotToRawGraph(engine.snapshot()))
      const initial = raw()
      check(
        !tools.resizeRectangle('measured', 'east', { x: 40, y: 0 }),
        'Measured rectangle must stay read-only'
      )
      check(
        tools.resizeRectangle('tile', 'north-east', { x: 40, y: -20 }),
        'Legacy opt-in failed'
      )
      const tile = engine.store.getNode('tile')!
      const size = readAppNodeSize(tile.attributes)
      check(size?.width === 240 && size.height === 60, 'Axis limits failed')
      check(
        tile.position?.x === -140 && tile.position.y === -10,
        'Opposite corner moved'
      )
      check(
        tile.attributes.portable === 'preserve',
        'Unrelated attributes were lost'
      )
      check(
        history.getState().undoCount === 1,
        'Expected exactly one undo step'
      )
      const changed = raw()
      check(history.undo().ok && raw() === initial, 'Resize undo is incomplete')
      check(history.redo().ok && raw() === changed, 'Resize redo is incomplete')
      const reopened = parseRawGraphJson(changed).nodes[0]
      check(
        readAppNodeSize(reopened.attributes ?? {})?.width === 240,
        'JSON lost width'
      )
      check(
        reopened.position?.x === -140 && reopened.position.y === -10,
        'JSON lost center'
      )
      let conflict = false
      try {
        // Exercise the runtime guard as a JavaScript caller can.
        Reflect.apply(createDiagramTools, undefined, [
          { ...config, rectangles: {}, resizeRectangles: {} }
        ])
      } catch (error) {
        conflict = error instanceof TypeError
      }
      check(
        conflict,
        'Simultaneous legacy and current options must be rejected'
      )
      return {
        handles,
        modernCorners,
        size,
        reopenedCenter: reopened.position,
        defaultDisabled: true,
        measuredReadOnly: true,
        undoRedo: true
      }
    } finally {
      installed.dispose()
    }
  } finally {
    history.dispose()
    engine.destroy()
  }
}

const stroke = '#c03454'
function labelGraph(
  marked: boolean,
  width: number,
  overlap: boolean,
  vertical?: 'top-to-bottom' | 'bottom-to-top'
): RawGraph {
  const secondX = overlap ? -220 : 100
  const startY = vertical === 'bottom-to-top' ? 80 : -80
  const endY = -startY
  return {
    nodes: [
      { id: 'a', position: { x: -220, y: startY } },
      { id: 'b', position: { x: vertical ? -220 : -60, y: endY } },
      { id: 'c', position: { x: secondX, y: startY } },
      { id: 'd', position: { x: secondX + (vertical ? 0 : 160), y: endY } }
    ],
    edges: [
      {
        id: 'legacy',
        source: 'a',
        target: 'b',
        label: 'Legacy route',
        attributes: {
          'graphora:style': {
            label: {
              backgroundFill: '#efeef2',
              backgroundStroke: stroke,
              backgroundStrokeWidth: width,
              ...(marked && { rotation: 'along-edge' })
            }
          }
        }
      },
      { id: 'neighbor', source: 'c', target: 'd', label: 'Neighbor route' }
    ]
  }
}

function labelsProbe(
  host: HTMLElement,
  graph: RawGraph,
  options: AutomaticLabelOptions,
  dpr: number,
  additionalLabels?: readonly AdditionalLabel[]
) {
  const { engine, renderer } = mount(
    host,
    graph,
    options,
    dpr,
    additionalLabels
  )
  try {
    engine.render()
    const { svg } = exportGraphSvg(renderer)
    const document = new DOMParser().parseFromString(svg, 'image/svg+xml')
    const rendered = Array.from(document.querySelectorAll('text'), (text) => ({
      text: text.textContent,
      rotation: Number(
        text
          .closest('g[transform^="rotate("]')
          ?.getAttribute('transform')
          ?.split(' ')[0]
          .slice(7) ?? 0
      ),
      center: {
        x: Number(text.getAttribute('x')),
        y: Number(text.querySelector('tspan')?.getAttribute('y'))
      }
    }))
    const main = rendered.find(({ text }) => text === 'Legacy route')
    const border = document.querySelector(`rect[stroke="${stroke}"]`)
    if (main) {
      const backing = document.querySelector('rect[fill="#efeef2"]')
      check(backing, 'The legacy label should have a painted backing')
      const attr = (name: string) => Number(backing.getAttribute(name))
      const pick = renderer.pickLabel({
        x: attr('x') + attr('width') / 2,
        y: attr('y') + attr('height') / 2
      })
      check(
        pick?.label.ownerId === 'legacy' ||
          ((options.pathLabelOverlap === 'allow' ||
            graph.edges?.some(
              (edge) => edge.id === 'neighbor' && edge.attributes
            )) &&
            pick?.label.ownerId === 'neighbor'),
        'Expected a hit in the visible path label'
      )
      if (border && Number(border.getAttribute('stroke-width')) === 6) {
        for (const name of ['x', 'y', 'width', 'height'])
          check(
            border.getAttribute(name) === backing.getAttribute(name),
            'Border was inset'
          )
        const angle = (main.rotation * Math.PI) / 180
        const x = attr('x') + attr('width') / 2
        const y = attr('y') + attr('height') / 2
        const hit = (gap: number) =>
          renderer.pickLabel({
            x: x - Math.sin(angle) * (attr('height') / 2 + gap),
            y: y + Math.cos(angle) * (attr('height') / 2 + gap)
          })
        check(
          hit(2)?.label.ownerId === 'legacy' && hit(4) === null,
          'Centered border pick bounds mismatch'
        )
      }
    }
    const png = renderer.exportImage({ pixelRatio: dpr })
    return {
      rendered,
      borderWidth: border ? Number(border.getAttribute('stroke-width')) : null,
      png: png.dataUrl,
      physicalWidth: png.width
    }
  } finally {
    engine.destroy()
  }
}

function runLabelCases(host: HTMLElement, dpr: number) {
  const all = { mode: 'all', pickable: true } as const
  const ordinary = labelsProbe(host, labelGraph(false, 1, false), all, dpr)
  const legacy = labelsProbe(host, labelGraph(true, 6, false), all, dpr)
  const thin = labelsProbe(host, labelGraph(true, 1, false), all, dpr)
  const noBorder = labelsProbe(host, labelGraph(true, 0, false), all, dpr)
  const global = labelsProbe(
    host,
    labelGraph(true, 6, false),
    { ...all, edgeOrientation: 'along-path' },
    dpr
  )
  const angles = (probe: typeof ordinary) =>
    probe.rendered.map(({ rotation }) => rotation)
  const vertical = (['top-to-bottom', 'bottom-to-top'] as const).map(
    (direction) => {
      const graph = labelGraph(true, 6, false, direction)
      const perLabel = angles(labelsProbe(host, graph, all, dpr))
      const native = angles(
        labelsProbe(host, graph, { ...all, edgeOrientation: 'along-path' }, dpr)
      )
      check(
        perLabel[0] === 90 && perLabel[1] === 0 && native[1] === 90,
        'Expected top-to-bottom text for both vertical opt-ins when the edge runs ' +
          direction
      )
      return { direction, alongEdge: perLabel[0], alongPath: native[1] }
    }
  )
  check(JSON.stringify(angles(ordinary)) === '[0,0]', 'Ordinary labels changed')
  check(
    JSON.stringify(angles(legacy)) === '[45,0]',
    'Per-label rotation changed the neighbor'
  )
  check(
    JSON.stringify(angles(global)) === '[45,45]',
    'Native orientation should apply renderer-wide'
  )
  check(
    legacy.borderWidth === 6 &&
      thin.borderWidth === 1 &&
      legacy.png !== thin.png,
    'Expected the explicit border width in SVG and PNG'
  )
  check(noBorder.borderWidth === null, 'A zero-width border should be hidden')
  check(legacy.physicalWidth === 720 * dpr, 'PNG backing size differs from DPR')

  const overlapGraph = labelGraph(false, 1, true)
  const perLabel = labelsProbe(
    host,
    {
      ...overlapGraph,
      edges: overlapGraph.edges!.map((edge) =>
        edge.id !== 'neighbor'
          ? edge
          : {
              ...edge,
              attributes: {
                'graphora:style': {
                  label: { rotation: 'along-edge', pathLabelOverlap: 'allow' }
                }
              }
            }
      )
    },
    { mode: 'automatic', pickable: true },
    dpr
  )
  check(
    perLabel.rendered.length === 2,
    'Second label did not honor its own overlap opt-in'
  )
  const counts = (['automatic', 'placement'] as const).map((mode) => {
    const options = {
      mode,
      pickable: true,
      edgeOrientation: 'along-path',
      maxPlacementMs: 1000
    } as const
    const vanilla = labelsProbe(host, overlapGraph, options, dpr)
    const requested = labelsProbe(
      host,
      overlapGraph,
      { ...options, pathLabelOverlap: 'allow' },
      dpr
    )
    check(vanilla.rendered.length < 2, 'The default collision policy changed')
    check(requested.rendered.length === 2, 'Expected both opted-in path labels')
    check(
      JSON.stringify(requested.rendered[0].center) ===
        JSON.stringify(requested.rendered[1].center),
      'The overlapping labels did not share a midpoint'
    )
    return {
      mode,
      ordinary: vanilla.rendered.length,
      allowed: requested.rendered.length
    }
  })
  const sameEdge = labelGraph(false, 0, false)
  const graph = {
    ...sameEdge,
    edges: [{ id: 'shared', source: 'a', target: 'b' }]
  }
  const legacyOverlap = (['automatic', 'placement'] as const).map((mode) => {
    const run = (pathLabelOverlap: 'allow' | 'avoid') => {
      const labels: AdditionalLabel[] = ['First', 'Second'].map(
        (text, index) => ({
          id: text,
          text,
          ownerType: 'edge',
          ownerId: 'shared',
          style: {
            rotation: 'along-edge',
            pathLabelOverlap: index ? pathLabelOverlap : 'avoid'
          }
        })
      )
      return labelsProbe(
        host,
        graph,
        { mode, maxPlacementMs: 1000 },
        dpr,
        labels
      ).rendered.length
    }
    const avoid = run('avoid')
    const allow = run('allow')
    check(
      avoid === 1 && allow === 2,
      'Alpha.2 allow/avoid policy differs in ' + mode
    )
    return { mode, avoid, allow }
  })
  return {
    dpr,
    angles: {
      ordinary: angles(ordinary),
      pilotAlias: angles(legacy),
      rendererWide: angles(global),
      vertical
    },
    borderWidth: {
      requested: 6,
      svg: legacy.borderWidth,
      differentPngFromOnePixel: true,
      zeroHidden: true,
      centeredAndPickable: true
    },
    visibleOverlapping: counts,
    perLabelOverlap: perLabel.rendered.length,
    legacyOverlap,
    pngBackingWidth: legacy.physicalWidth
  }
}

export function runDiagramHostProbe(host: HTMLElement) {
  return {
    rectangles: resizeProbe(host),
    labels: [runLabelCases(host, 1), runLabelCases(host, 2)]
  }
}

const standalone = document.querySelector<HTMLElement>('#graph')
if (standalone) {
  document.querySelector('#result')!.textContent = JSON.stringify(
    runDiagramHostProbe(standalone),
    null,
    2
  )
}
