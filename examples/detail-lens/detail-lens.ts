import type { GraphId, RawGraph } from '@graphspotlight/core'
import {
  createGraphEngine,
  type GraphViewSnapshot
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'

const graph = {
  nodes: [
    { id: 'intake', label: 'Intake', position: { x: -42, y: 0 } },
    { id: 'relay-east', label: 'Relay East', position: { x: 11, y: -33 } },
    { id: 'relay-west', label: 'Relay West', position: { x: 9, y: 32 } },
    { id: 'queue', label: 'Queue', position: { x: -98, y: 42 } },
    { id: 'archive', label: 'Archive', position: { x: 89, y: 20 } },
    { id: 'audit', label: 'Audit', position: { x: -88, y: -55 } },
    { id: 'hub', label: 'Hub', position: { x: 85, y: -47 } }
  ],
  edges: [
    {
      id: 'intake-east',
      source: 'intake',
      target: 'relay-east',
      directed: true
    },
    {
      id: 'west-intake',
      source: 'relay-west',
      target: 'intake',
      directed: true
    },
    {
      id: 'east-archive',
      source: 'relay-east',
      target: 'archive',
      directed: true
    },
    { id: 'west-hub', source: 'relay-west', target: 'hub', directed: true },
    { id: 'audit-queue', source: 'audit', target: 'queue', directed: true },
    { id: 'hub-archive', source: 'hub', target: 'archive', directed: true }
  ]
} satisfies RawGraph

// Consume the main view's filtered adjacency and preserve the original records.
function scopeOf(view: GraphViewSnapshot, id: GraphId | null) {
  const anchor = view.nodes.find((node) => node.id === id)
  if (!anchor?.position) return null
  const incident = view.viewAdjacency.incident.find(
    ({ nodeKey }) => nodeKey === anchor.key
  )
  const keys = new Set(incident?.edgeKeys)
  const edges = view.edges.filter((edge) => keys.has(edge.key))
  const included = new Set<GraphId>([anchor.id])
  for (const edge of edges) {
    included.add(edge.source)
    included.add(edge.target)
  }
  return { anchor, included, edges }
}

function createView(surface: HTMLElement, zoom: number, labelSize: number) {
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    graph,
    renderer,
    viewport: createViewport({
      width: surface.clientWidth,
      height: surface.clientHeight,
      center: { x: 0, y: 0 },
      minZoom: 0.6,
      maxZoom: 3,
      zoom
    }),
    theme: {
      backgroundColor: '#eef5f7',
      node: {
        radius: 10,
        fill: '#cae7e0',
        stroke: '#254c57',
        strokeWidth: 1.5
      },
      edge: { stroke: '#435b66', strokeWidth: 1.8 },
      label: { fontSize: labelSize, fill: '#12323d' }
    },
    interactionStyles: {
      selection: { node: { stroke: '#994018', strokeWidth: 3 } }
    }
  })
  return { engine, renderer, surface }
}

export function mountDetailLens(host: HTMLElement) {
  const element = <T extends HTMLElement = HTMLElement>(id: string) =>
    host.querySelector<T>('#' + id)!
  const open = element<HTMLButtonElement>('open-lens')
  const panel = element('lens')
  const picker = element<HTMLSelectElement>('focus-node')
  const main = createView(element('overview-surface'), 1, 12)
  const owner = new AbortController()
  const signal = owner.signal
  let selection: GraphId | null = null
  let lens: ReturnType<typeof createView> | undefined
  let lensZoom = 1.65

  function reportCamera() {
    const { center, zoom } = main.engine.getViewport()
    element('camera').textContent =
      `Center ${center.x.toFixed(2)}, ${center.y.toFixed(2)} · Zoom ${zoom.toFixed(2)}×`
  }

  function refreshLens(scope = scopeOf(main.engine.viewSnapshot(), selection)) {
    if (!lens) return
    // Scope only the second view. No writes to overview positions, filters or camera.
    const edgeIds = new Set(scope?.edges.map((edge) => edge.id))
    lens.engine.setViewFilters([
      {
        id: 'lens-nodes',
        kind: 'node-filter',
        predicate: ({ id }) => scope?.included.has(id) === true
      },
      {
        id: 'lens-edges',
        kind: 'edge-filter',
        predicate: ({ id }) => edgeIds.has(id)
      }
    ])
    const position = scope?.anchor.position
    if (position) lens.engine.setViewport({ center: position, zoom: lensZoom })
    lens.engine.setInteractionState({
      ...lens.engine.getInteractionState(),
      selectedNodeIds: scope ? [scope.anchor.id] : []
    })
    element('lens-status').textContent = scope
      ? `${scope.anchor.label ?? scope.anchor.id} · ID ${scope.anchor.id} · ${lensZoom.toFixed(2)}× · Direct routes: ${scope.edges.length}`
      : 'The focused node is unavailable. Select a visible node in the overview.'
    for (const id of ['lens-zoom', 'lens-svg', 'lens-png'])
      element<HTMLButtonElement>(id).disabled = !scope
  }

  function refresh() {
    const view = main.engine.viewSnapshot()
    if (!view.nodes.some((node) => node.id === selection)) selection = null
    const scope = scopeOf(view, selection)
    const labels = new Map(
      view.nodes.map((node) => [node.id, node.label ?? String(node.id)])
    )
    const options = [new Option('No focus', '')]
    for (const node of view.nodes)
      options.push(new Option(labels.get(node.id), node.key))
    picker.replaceChildren(...options)
    picker.value = selection === null ? '' : String(selection)
    open.disabled = selection === null && lens === undefined
    element('selection').textContent =
      selection === null
        ? 'No node selected.'
        : `${labels.get(selection)} · ID ${selection}`
    const routes =
      scope?.edges.map(
        ({ source, target, directed }) =>
          `${labels.get(source)} ${directed ? 'sends to' : 'is connected to'} ${labels.get(target)}`
      ) ?? []
    element('routes').replaceChildren(
      ...(routes.length ? routes : ['No visible direct routes.']).map(
        (text) => {
          const item = document.createElement('li')
          item.textContent = text
          return item
        }
      )
    )
    main.engine.setInteractionState({
      ...main.engine.getInteractionState(),
      selectedNodeIds: selection === null ? [] : [selection]
    })
    refreshLens(scope)
  }

  function closeLens(restoreFocus = true) {
    if (!lens) return
    lens.engine.destroy()
    lens = undefined
    panel.hidden = true
    open.setAttribute('aria-expanded', 'false')
    if (restoreFocus) {
      if (selection === null) picker.focus()
      else open.focus()
    }
    open.disabled = selection === null
  }

  function showLens() {
    if (!lens && selection !== null) {
      panel.hidden = false
      lensZoom = 1.65
      element('lens-zoom').textContent = 'Increase lens zoom'
      lens = createView(element('lens-surface'), lensZoom, 16)
      refreshLens()
      lens.engine.mount(lens.surface)
      open.setAttribute('aria-expanded', 'true')
    }
    if (lens) element('lens-heading').focus()
  }

  function download(name: string, dataUrl: string) {
    const link = document.createElement('a')
    link.href = dataUrl
    link.download = name
    link.click()
  }

  main.engine.mount(main.surface)
  const stopCamera = main.engine.onLifecycle('render:after', reportCamera)
  const input = attachGraphInput(main.surface, main.engine, main.renderer, {
    policy: { drag: false, touchOwnership: 'graph' },
    onClick(picked) {
      selection =
        picked?.type === 'node'
          ? (main.engine
              .viewSnapshot()
              .nodes.find(({ id }) => id === picked.nodeId)?.id ?? null)
          : null
      refresh()
    }
  })
  picker.addEventListener(
    'change',
    () => {
      selection =
        main.engine.viewSnapshot().nodes.find(({ key }) => key === picker.value)
          ?.id ?? null
      refresh()
    },
    { signal }
  )
  const filter = element<HTMLInputElement>('filter')
  filter.addEventListener(
    'change',
    () => {
      main.engine.setViewFilters(
        filter.checked
          ? [
              {
                id: 'hide-east',
                kind: 'node-filter',
                predicate: ({ id }) => id !== 'relay-east'
              }
            ]
          : []
      )
      refresh()
    },
    { signal }
  )
  element('main-zoom').addEventListener(
    'click',
    () => {
      const { zoom } = main.engine.getViewport()
      main.engine.setViewport({ zoom: zoom === 1 ? 1.25 : 1 })
    },
    { signal }
  )
  element('lens-zoom').addEventListener(
    'click',
    () => {
      lensZoom = lensZoom === 1.65 ? 2.1 : 1.65
      element('lens-zoom').textContent =
        lensZoom === 1.65 ? 'Increase lens zoom' : 'Reset lens zoom'
      refreshLens()
    },
    { signal }
  )
  open.addEventListener('click', showLens, { signal })
  element('close-lens').addEventListener('click', () => closeLens(), { signal })
  panel.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || event.isComposing) return
      event.preventDefault()
      closeLens()
    },
    { signal }
  )
  element('main-svg').addEventListener(
    'click',
    () => {
      download(
        'overview.svg',
        main.renderer.exportSvg({ scope: 'viewport' }).dataUrl
      )
    },
    { signal }
  )
  element('lens-svg').addEventListener(
    'click',
    () => {
      if (lens)
        download(
          'lens.svg',
          lens.renderer.exportSvg({ scope: 'viewport' }).dataUrl
        )
    },
    { signal }
  )
  element('lens-png').addEventListener(
    'click',
    () => {
      if (lens)
        download(
          'lens.png',
          lens.renderer.exportImage({
            scope: 'viewport',
            type: 'image/png',
            pixelRatio: 1
          }).dataUrl
        )
    },
    { signal }
  )
  function dispose() {
    if (signal.aborted) return
    owner.abort()
    input()
    stopCamera()
    closeLens(false)
    main.engine.destroy()
  }
  window.addEventListener(
    'pagehide',
    (event) => {
      if (!event.persisted) dispose()
    },
    { signal }
  )
  refresh()
  reportCamera()
  return dispose
}
