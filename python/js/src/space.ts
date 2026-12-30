import { createGraphStore, type RawGraph } from '@graphspotlight/core'
import { createInitialLayout } from '@graphspotlight/layouts'
import {
  createSpatialRenderer,
  createSpatialSceneSource,
  darkSpatialTheme,
  lightSpatialTheme,
  type SpatialBinding,
  type SpatialRenderer
} from '@graphspotlight/spatial'
import { createToolbar } from './controls'
import { renderKeys } from './keys'
import type { GraphData, Model, NodeData, Space } from './model'
import { createColorReader } from './scales'
import { createShell } from './shell'
import { detectMode, getColors, watchMode, paintFrame } from './theme'
import './widget.css'
import './space.css'

function render({ model, el }: { model: Model; el: HTMLElement }) {
  const { ownerDocument: document } = el
  let graph = model.get('_graph')
  let options = model.get('_options')
  let view: SpatialRenderer | undefined
  let dispose = () => {}
  let isTelling = false

  const toolbar = createToolbar(document, {
    zoom(factor) {
      if (!view) return
      const { distance } = view.getCamera()
      view.setCamera({ distance: distance / factor })
    },
    fit: () => view?.fit(),
    toggleTable() {},
    async saveImage() {
      if (!view) return
      const link = document.createElement('a')
      link.href = URL.createObjectURL(await view.exportPng())
      link.download = 'graph.png'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
    }
  })
  const { root, stage, message, legend } = createShell(el, toolbar.element)
  const views = document.createElement('div')
  views.className = 'graphspotlight-views'
  for (const [name, preset] of [
    ['3D', 'isometric'],
    ['Top', 'top'],
    ['Front', 'front'],
    ['Side', 'side']
  ] as const) {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = name
    button.addEventListener('click', () => view?.setView(preset))
    views.append(button)
  }
  toolbar.filter.append(views)

  const search = document.createElement('input')
  search.type = 'search'
  search.placeholder = 'Find a node'
  search.setAttribute('aria-label', 'Find a node')
  search.addEventListener('change', () => {
    const wanted = search.value.trim().toLowerCase()
    if (!wanted) return
    const node =
      graph.nodes.find(({ label }) => label.toLowerCase() === wanted) ??
      graph.nodes.find(({ label }) => label.toLowerCase().includes(wanted))
    search.setAttribute('aria-invalid', String(!node))
    if (!node) return
    view?.focusNode(node.id)
    view?.select(node.id)
  })
  search.addEventListener('input', () => search.removeAttribute('aria-invalid'))
  toolbar.search.append(search)

  let run = 0
  /** Nodes on a plane keep their places while only the colors change. */
  let plan: { graph: GraphData; places: Places } | undefined

  async function draw() {
    const current = ++run
    if (options.space && 'layers' in options.space && plan?.graph !== graph) {
      const { positions } = await createInitialLayout().run(
        createGraphStore<NodeData>(toRawGraph(graph)).snapshot()
      )
      if (current !== run) return
      plan = {
        graph,
        places: new Map(
          positions.map(({ id, position }) => [String(id), position])
        )
      }
    }
    const camera = view?.getCamera()
    dispose()
    const mode = options.theme === 'auto' ? detectMode(el) : options.theme
    const colors = getColors(options.palette, mode)
    const color = createColorReader(colors)
    root.dataset.mode = mode
    paintFrame(root, options.palette, colors)
    root.style.height = `${options.height}px`
    toolbar.update(graph, options)
    renderKeys(legend, options, colors)
    message.textContent =
      graph.nodes.length === 0 ? 'This graph has no nodes.' : ''
    const data = new Map(graph.nodes.map((node) => [node.id, node]))
    const scene = createSpatialSceneSource(
      createGraphStore<NodeData>(toRawGraph(graph, plan?.places)),
      toBinding(options.space!)
    )
    view = createSpatialRenderer({
      container: stage,
      scene,
      label: options.title || 'Graph in 3D',
      ...(camera && { camera }),
      theme: {
        ...(mode === 'dark' ? darkSpatialTheme : lightSpatialTheme),
        background: colors.surface,
        edge: colors.edge,
        node: colors.groups[0]!,
        label: colors.text,
        labelHalo: colors.surface,
        selection: colors.accent,
        hover: colors.near
      },
      nodeColor: ({ id }) =>
        color(data.get(String(id))?.color, options.nodeColor) ??
        colors.groups[0]!,
      wheel: options.wheelZoom ? 'always' : 'with-modifier',
      onSelectionChange(node) {
        if (isTelling) return
        model.set('_selection', {
          nodes: node ? [String(node.id)] : [],
          edges: []
        })
        model.save_changes()
      }
    })
    const shown = view
    dispose = () => {
      shown.dispose()
      scene.dispose()
    }
    selectionFromModel()
  }

  function selectionFromModel() {
    const { nodes } = model.get('_selection')
    isTelling = true
    try {
      view?.select(nodes[0] ?? null)
      view?.setHighlight(nodes.length > 1 ? nodes : null)
    } finally {
      isTelling = false
    }
  }

  const redraw = () =>
    void draw().catch((error: unknown) => {
      message.textContent =
        'The graph cannot be shown. The browser console has details.'
      console.error('GraphSpotlight:', error)
    })
  const onChange = () => {
    graph = model.get('_graph')
    options = model.get('_options')
    redraw()
  }
  async function save(id: number | undefined) {
    try {
      const picture = await view!.exportPng()
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result)
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(picture)
      })
      model.send?.({ type: 'saved', id, data })
    } catch (error) {
      model.send?.({ type: 'saved', id, error: String(error) })
    }
  }
  const onMessage = (content: {
    type?: string
    ids?: string[]
    id?: number
  }) => {
    if (content.type === 'save') void save(content.id)
    if (content.type === 'fit') view?.fit()
    if (content.type === 'focus' && content.ids?.[0])
      view?.focusNode(content.ids[0])
  }
  const keepKeys = (event: KeyboardEvent) => event.stopPropagation()
  stage.addEventListener('keydown', keepKeys)
  model.on('change:_graph', onChange)
  model.on('change:_options', onChange)
  model.on('change:_selection', selectionFromModel)
  model.on('msg:custom', onMessage)
  const stopWatching = watchMode(el, redraw)
  redraw()

  return () => {
    model.off('change:_graph', onChange)
    model.off('change:_options', onChange)
    model.off('change:_selection', selectionFromModel)
    model.off('msg:custom', onMessage)
    stopWatching()
    run++
    dispose()
    root.remove()
  }
}

function toBinding(space: Space): SpatialBinding<NodeData> {
  if ('layers' in space)
    return {
      kind: 'layers',
      layers: space.layers.map((label) => ({ id: label, label })),
      layerOf: ({ data }) => data?.layer
    }
  const [x, y, z] = space.axes
  return {
    kind: 'xyz',
    units: space.unit,
    axes: { x: { label: x }, y: { label: y }, z: { label: z } },
    coordinates: ({ data }) =>
      data?.place && { x: data.place[0], y: data.place[1], z: data.place[2] }
  }
}

type Places = ReadonlyMap<string, { readonly x: number; readonly y: number }>

const toRawGraph = (
  { nodes, edges }: GraphData,
  places?: Places
): RawGraph<NodeData> => ({
  nodes: nodes.map((node) => {
    const { id, label } = node
    const position = places?.get(id)
    return { id, label, data: node, ...(position && { position }) }
  }),
  edges: edges.map(({ id, source, target, directed }) => ({
    id,
    source,
    target,
    directed
  }))
})

export default { render }
