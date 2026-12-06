import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import {
  CanvasGraphRenderer,
  createGraphAnnotationLayer,
  createGraphAnnotations,
  parseGraphAnnotations,
  resolveGraphAnnotations,
  type CanvasGraphLayer,
  type GraphAnnotationLimits,
  type GraphAnnotationMeasure,
  type GraphAnnotationStatus,
  type GraphAnnotationStyle,
  type GraphAnnotationsDocument,
  type RenderSnapshot,
  type ScreenPoint,
  type ViewportSize
} from '@graphspotlight/renderer'

const noteId = 'relay-review'
const storageKey = 'graphspotlight:synthetic-relay-note:v1'
const lineColor = '#6941a5'
const limits: GraphAnnotationLimits = {
  maxAnnotations: 1,
  maxTextLength: 128,
  maxTotalTextLength: 128,
  maxDocumentLength: 1600
}
export type NoteRelay = 'relay-west' | 'relay-east'

const fixture: GraphAnnotationsDocument = {
  version: 1,
  annotations: [
    {
      id: noteId,
      text: 'Review <route>',
      anchor: { type: 'node', id: 'relay-west' },
      screenOffset: { x: 0, y: -82 }
    }
  ]
}

const boxStyle: GraphAnnotationStyle = {
  fontFamily: 'sans-serif',
  fontSize: 14,
  color: '#ffffff',
  backgroundColor: '#322450',
  maxWidth: 124,
  maxLines: 2,
  padding: 7
}

function isRelay(id: unknown): id is NoteRelay {
  return id === 'relay-west' || id === 'relay-east'
}

type Segment = {
  readonly owner: ScreenPoint
  readonly box: ScreenPoint
}

type LeaderResolution =
  | { readonly leaderStatus: 'drawn'; readonly line: Segment }
  | {
      readonly leaderStatus: 'anchor-outside' | 'anchor-covered' | 'unavailable'
      readonly line: undefined
    }

function connector(
  owner: ScreenPoint,
  center: ScreenPoint,
  width: number,
  height: number,
  viewport: ViewportSize
): LeaderResolution {
  if (
    owner.x < 0 ||
    owner.x > viewport.width ||
    owner.y < 0 ||
    owner.y > viewport.height
  )
    return { leaderStatus: 'anchor-outside', line: undefined }
  const dx = owner.x - center.x
  const dy = owner.y - center.y
  const halfWidth = width / 2
  const halfHeight = height / 2
  if (Math.abs(dx) <= halfWidth && Math.abs(dy) <= halfHeight)
    return { leaderStatus: 'anchor-covered', line: undefined }
  const factor = Math.min(halfWidth / Math.abs(dx), halfHeight / Math.abs(dy))
  return {
    leaderStatus: 'drawn',
    line: {
      owner,
      box: { x: center.x + dx * factor, y: center.y + dy * factor }
    }
  }
}

export interface PersistentNoteReadout {
  readonly note: GraphAnnotationsDocument['annotations'][number] | undefined
  readonly status: GraphAnnotationStatus | 'empty'
  readonly leaderStatus: LeaderResolution['leaderStatus']
  readonly line: Segment | undefined
  readonly visibleRelays: readonly NoteRelay[]
  readonly hidden: NoteRelay | undefined
  readonly zoom: number
  readonly storage: string
}

/** One fixture note. The host opts in to drawing its leader on each frame. */
export function mountPersistentNote(
  host: HTMLElement,
  publish: (readout: PersistentNoteReadout) => void
) {
  const browser = host.ownerDocument.defaultView!
  let storage = ''
  let initial = fixture
  try {
    const json = browser.localStorage.getItem(storageKey)
    if (json !== null) {
      const saved = parseGraphAnnotations(json, limits)
      for (const note of saved.annotations)
        if (
          note.id !== noteId ||
          note.anchor.type !== 'node' ||
          !isRelay(note.anchor.id)
        )
          throw new Error('Saved note does not belong to this fixture.')
      initial = saved
      storage = 'Restored the saved note document.'
    }
  } catch {
    storage = 'Saved note unavailable. Showing the example.'
  }

  const notes = createGraphAnnotations(initial, limits)
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    renderer,
    graph: {
      nodes: [
        { id: 'relay-west', label: 'Relay', position: { x: -72, y: 28 } },
        { id: 'relay-east', label: 'Relay', position: { x: 72, y: 28 } }
      ],
      edges: [
        {
          id: 'handoff',
          source: 'relay-west',
          target: 'relay-east',
          directed: true
        }
      ]
    },
    layout: {
      name: 'relay-layout-fixture',
      run(snapshot) {
        return {
          bounds: null,
          positions: snapshot.nodes.map(({ id, key }) => ({
            id,
            key,
            position: id === 'relay-west' ? { x: -48, y: 0 } : { x: 45, y: 66 }
          }))
        }
      }
    },
    theme: {
      backgroundColor: '#f6f5fb',
      node: { radius: 23, fill: '#d7e3f4', stroke: '#587097' },
      edge: { stroke: '#637ba0', strokeWidth: 2 }
    }
  })
  const measurement = host.ownerDocument
    .createElement('canvas')
    .getContext('2d')
  if (!measurement) throw new Error('Canvas text measurement is unavailable.')
  const measureText: GraphAnnotationMeasure = (text, style) => {
    measurement.font = `normal ${style.fontSize}px ${style.fontFamily}`
    measurement.direction = style.direction ?? 'ltr'
    return measurement.measureText(text)
  }
  const sourceContext = () => ({
    source: engine.snapshot(),
    view: engine.viewSnapshot()
  })
  function resolveLeader(snapshot: RenderSnapshot) {
    const { annotations } = resolveGraphAnnotations(
      snapshot,
      sourceContext(),
      notes.getState(),
      measureText,
      boxStyle
    )
    const item = annotations.at(0)
    const leader: LeaderResolution =
      item?.status === 'visible' &&
      item.anchor &&
      item.center &&
      item.textLayout
        ? connector(
            item.anchor,
            item.center,
            item.textLayout.width,
            item.textLayout.height,
            snapshot.viewport
          )
        : { leaderStatus: 'unavailable', line: undefined }
    return { status: item?.status ?? 'empty', ...leader } as const
  }

  let active = true
  let live = false
  let hidden: NoteRelay | undefined
  let lastDraw: ReturnType<typeof resolveLeader> = {
    status: 'empty',
    leaderStatus: 'unavailable',
    line: undefined
  }
  const leaders: CanvasGraphLayer = {
    id: 'relay-note-leader',
    type: 'canvas',
    coordinates: 'screen',
    order: 'overlay',
    draw(context, { snapshot }) {
      const result = resolveLeader(snapshot)
      if (live) lastDraw = result
      if (!result.line) return
      const { owner, box } = result.line
      context.strokeStyle = lineColor
      context.fillStyle = lineColor
      context.lineWidth = 2
      context.beginPath()
      context.moveTo(owner.x, owner.y)
      context.lineTo(box.x, box.y)
      context.stroke()
      context.beginPath()
      context.arc(owner.x, owner.y, 4, 0, Math.PI * 2)
      context.fill()
    },
    svg({ snapshot }) {
      const { line } = resolveLeader(snapshot)
      if (!line) return []
      const { owner, box } = line
      return [
        {
          type: 'line',
          x1: owner.x,
          y1: owner.y,
          x2: box.x,
          y2: box.y,
          stroke: lineColor,
          strokeWidth: 2
        },
        { type: 'circle', cx: owner.x, cy: owner.y, r: 4, fill: lineColor }
      ]
    }
  }
  renderer.addLayer(leaders)
  renderer.addLayer(
    createGraphAnnotationLayer({
      id: 'relay-note-text',
      registry: notes,
      sourceContext,
      measureText,
      style: boxStyle
    })
  )

  function report() {
    publish({
      ...lastDraw,
      note: notes.getState().annotations[0],
      visibleRelays: engine
        .viewSnapshot()
        .nodes.map(({ id }) => id)
        .filter(isRelay),
      zoom: engine.getViewport().zoom,
      hidden,
      storage
    })
  }
  const before = engine.onLifecycle('render:before', () => {
    live = true
  })
  const after = engine.onLifecycle('render:after', () => {
    live = false
    report()
  })
  const noteOwner = () => {
    const anchor = notes.getState().annotations[0]?.anchor
    return anchor?.type === 'node' && isRelay(anchor.id) ? anchor.id : undefined
  }
  function anchorTo(id: NoteRelay) {
    const note = notes.getState().annotations[0]
    if (
      note &&
      id !== noteOwner() &&
      engine.viewSnapshot().nodes.some((node) => node.id === id)
    ) {
      notes.upsert({ ...note, anchor: { type: 'node', id } })
      engine.render()
    }
  }
  engine.mount(host)
  const detachInput = attachGraphInput(host, engine, renderer, {
    policy: { touchOwnership: 'page', pan: false, zoom: false },
    onClick(hit) {
      if (hit?.type === 'node' && isRelay(hit.nodeId)) anchorTo(hit.nodeId)
    }
  })
  engine.render()

  return {
    anchorTo,
    async reflow() {
      await engine.runLayout({ fitToView: false })
      if (active) engine.render()
    },
    toggleZoom() {
      engine.setViewport({
        zoom: engine.getViewport().zoom === 1.25 ? 1 : 1.25
      })
      engine.render()
    },
    toggleSourceFilter() {
      hidden = hidden ? undefined : noteOwner()
      const hiddenId = hidden
      engine.setViewFilters(
        hiddenId === undefined
          ? []
          : [
              {
                id: 'hide-noted-source',
                kind: 'node-filter',
                predicate: (node) => node.id !== hiddenId
              }
            ]
      )
      engine.render()
    },
    removeSource() {
      const id = noteOwner()
      if (id && engine.store.getNode(id)) engine.store.removeNode(id)
      engine.render()
    },
    deleteNote() {
      notes.remove(noteId)
      engine.render()
    },
    save() {
      try {
        browser.localStorage.setItem(
          storageKey,
          JSON.stringify(notes.capture())
        )
        storage = 'Saved the note document in this browser.'
      } catch {
        storage = 'Unable to save the note document.'
      }
      report()
    },
    exportViewport() {
      engine.render()
      return {
        png: renderer.exportImage({ scope: 'viewport', pixelRatio: 2 }),
        svg: renderer.exportSvg({
          scope: 'viewport',
          unsupportedVisuals: 'error'
        })
      }
    },
    exportCrop() {
      engine.render()
      return renderer.exportSvg({
        scope: 'graph',
        padding: 0,
        unsupportedVisuals: 'error'
      })
    },
    destroy() {
      active = false
      detachInput()
      before()
      after()
      engine.destroy()
    }
  }
}
