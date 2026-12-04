import {
  parseRawGraphJson,
  serializeRawGraph,
  snapshotToRawGraph,
  type RawGraph
} from '@graphspotlight/core'
import { createEditHistory } from '@graphspotlight/editing'
import {
  createGraphEngine,
  installGraphExtension
} from '@graphspotlight/engine'
import {
  CanvasGraphRenderer,
  exportGraphSvg,
  type AutomaticLabelOptions
} from '@graphspotlight/renderer'
import {
  createCompatibleDiagramTools,
  GRAPHORA_NODE_SIZE_ATTRIBUTE,
  readAppNodeSize
} from './rectangles.js'

const host = document.querySelector<HTMLElement>('#graph')!
const status = document.querySelector('#result')!

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

function mount(graph: RawGraph, labels?: AutomaticLabelOptions, dpr = 1) {
  const renderer = new CanvasGraphRenderer({ labels, pixelRatio: () => dpr })
  const engine = createGraphEngine({ graph, renderer })
  engine.mount(host)
  engine.resize({ width: 720, height: 400 })
  return { engine, renderer }
}

function resizeProbe() {
  const { engine, renderer } = mount({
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
    const defaultController = createCompatibleDiagramTools(config)
    const defaultInstallation = installGraphExtension(engine, defaultController)
    try {
      check(
        !defaultController.resizeRectangle('tile', { width: 240, height: 60 }),
        'Default must not opt in to app-owned rectangle resize'
      )
    } finally {
      defaultInstallation.dispose()
    }
    const tools = createCompatibleDiagramTools({
      ...config,
      resizeRectangles: { minWidth: 100, maxWidth: 240, minHeight: 30 }
    })
    const installed = installGraphExtension(engine, tools)
    try {
      engine.setInteractionState({ selectedNodeIds: ['tile', 'measured'] })
      engine.render()
      const handles = tools.getHandles().map(({ id, corner }) => [id, corner])
      check(
        JSON.stringify(handles) ===
          JSON.stringify([
            ['tile', 'nw'],
            ['tile', 'ne'],
            ['tile', 'se'],
            ['tile', 'sw']
          ]),
        'Expected exactly four owned rectangle corners: ' +
          JSON.stringify(handles)
      )
      const raw = () => serializeRawGraph(snapshotToRawGraph(engine.snapshot()))
      const initial = raw()
      check(
        !tools.resizeRectangle('measured', { width: 240, height: 50 }),
        'Measured rectangle must stay read-only'
      )
      check(
        tools.resizeRectangle('tile', { width: 260, height: 60 }, 'ne'),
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
        createCompatibleDiagramTools({
          ...config,
          rectangles: {},
          resizeRectangles: {}
        })
      } catch (error) {
        conflict = error instanceof TypeError
      }
      check(
        conflict,
        'Simultaneous legacy and current options must be rejected'
      )
      return {
        handles,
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
  overlap: boolean
): RawGraph {
  const secondX = overlap ? -220 : 100
  return {
    nodes: [
      { id: 'a', position: { x: -220, y: -80 } },
      { id: 'b', position: { x: -60, y: 80 } },
      { id: 'c', position: { x: secondX, y: -80 } },
      { id: 'd', position: { x: secondX + 160, y: 80 } }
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
  graph: RawGraph,
  options: AutomaticLabelOptions,
  dpr: number
) {
  const { engine, renderer } = mount(graph, options, dpr)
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
      check(border, 'The legacy label should have a colored border')
      const attr = (name: string) => Number(border.getAttribute(name))
      const pick = renderer.pickLabel({
        x: attr('x') + attr('width') / 2,
        y: attr('y') + attr('height') / 2
      })
      check(
        pick?.label.ownerId === 'legacy',
        'Expected a hit in the visible label border'
      )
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

function runLabelCases(dpr: number) {
  const all = { mode: 'all', pickable: true } as const
  const ordinary = labelsProbe(labelGraph(false, 1, false), all, dpr)
  const legacy = labelsProbe(labelGraph(true, 6, false), all, dpr)
  const global = labelsProbe(
    labelGraph(true, 6, false),
    { ...all, edgeOrientation: 'along-path' },
    dpr
  )
  const angles = (probe: typeof ordinary) =>
    probe.rendered.map(({ rotation }) => rotation)
  check(JSON.stringify(angles(ordinary)) === '[0,0]', 'Ordinary labels changed')
  check(
    JSON.stringify(angles(legacy)) === '[0,0]',
    'Expected old per-label option gap on the pinned SDK'
  )
  check(
    JSON.stringify(angles(global)) === '[45,45]',
    'Native orientation should apply renderer-wide'
  )
  check(
    legacy.borderWidth === 1 && ordinary.png === legacy.png,
    'Expected the requested border width to be ignored by SVG and PNG'
  )
  check(legacy.physicalWidth === 720 * dpr, 'PNG backing size differs from DPR')

  const automatic = {
    mode: 'automatic',
    pickable: true,
    edgeOrientation: 'along-path'
  } as const
  const legacyOverlap = { ...automatic, pathLabelOverlap: 'allow' } as const
  const overlapGraph = labelGraph(false, 1, true)
  const vanilla = labelsProbe(overlapGraph, automatic, dpr)
  const requestedOverlap = labelsProbe(overlapGraph, legacyOverlap, dpr)
  check(
    vanilla.rendered.length === 1,
    'The overlap control must cull one label'
  )
  check(
    JSON.stringify(requestedOverlap.rendered) ===
      JSON.stringify(vanilla.rendered),
    'Expected pathLabelOverlap to have no effect on the pinned SDK'
  )
  return {
    dpr,
    angles: {
      ordinary: angles(ordinary),
      pilotAlias: angles(legacy),
      rendererWide: angles(global)
    },
    borderWidth: {
      requested: 6,
      svg: legacy.borderWidth,
      samePngAsOnePixel: true
    },
    visibleOverlapping: {
      ordinary: vanilla.rendered.length,
      pilotAlias: requestedOverlap.rendered.length
    },
    pngBackingWidth: legacy.physicalWidth
  }
}

status.textContent = JSON.stringify(
  { rectangles: resizeProbe(), labels: [runLabelCases(1), runLabelCases(2)] },
  null,
  2
)
