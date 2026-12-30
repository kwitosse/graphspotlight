import { createLeafletAdapter } from '@graphspotlight/adapter-maplibre/leaflet'
import type { RawGraph } from '@graphspotlight/core'
import { createGraphEngine, type GraphStyleRules } from '@graphspotlight/engine'
import {
  createSelectionState,
  selectionToInteractionRenderState,
  type SelectionState
} from '@graphspotlight/interactions'
import * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import land from '../../../examples/geo-maplibre/other-maps/land.json'
import { createToolbar } from './controls'
import { attachExploring } from './explore'
import { exportMap } from './map-picture'
import type { EdgeData, GraphData, Model, NodeData } from './model'
import {
  arrowSize,
  createColorReader,
  defined,
  readRadius,
  readDash,
  readWidth
} from './scales'
import { createShell } from './shell'
import {
  detectMode,
  getColors,
  interactionStyles,
  mix,
  paintFrame,
  renderTheme,
  watchMode
} from './theme'
import './widget.css'
import './map.css'

/** A single place needs its surroundings to be recognized. */
const CLOSEST = 6
/** The shapes of the land are too coarse for a closer look at one node. */
const CLOSEST_TO_NODE = 4
const LARGE_NODES = 250
const MAP_RADIUS = { default: 8, min: 5, max: 24 }

function render({ model, el }: { model: Model; el: HTMLElement }) {
  const { ownerDocument: document } = el
  let graph = model.get('_graph')
  let options = model.get('_options')
  const toolbar = createToolbar(document, {
    zoom: (factor) => void map.setZoom(map.getZoom() + Math.sign(factor - 1)),
    fit: () => fit(400),
    async saveImage() {
      try {
        const link = document.createElement('a')
        link.href = await picture()
        link.download = 'map.png'
        link.click()
      } catch (error) {
        message.textContent = (error as Error).message
        setTimeout(showMessage, 6000)
      }
    },
    toggleTable() {
      exploring.toggleTable(options)
      updateHeight()
    }
  })
  const { root, stage, message, legend, timeline, events, table } = createShell(
    el,
    toolbar.element
  )
  const place = document.createElement('div')
  place.className = 'graphspotlight-map'
  stage.prepend(place)

  const map = L.map(place, {
    center: [20, 0],
    zoom: 1,
    zoomControl: false,
    // Whole levels would often leave half of the view empty.
    zoomSnap: 0.25,
    zoomDelta: 1,
    minZoom: 0
  })
  map.attributionControl.setPrefix(false)
  let ground: L.Layer[] = []
  let drawnGround = ''
  let drawnColors = getColors('default', 'light')
  const overlay = document.createElement('div')
  overlay.className = 'graphspotlight-map-graph'
  place.append(overlay)

  const adapter = createLeafletAdapter<NodeData, EdgeData>({
    binding: {
      id: 'places',
      read: ({ data }) =>
        data?.place && { longitude: data.place[0]!, latitude: data.place[1]! }
    },
    edgeRoute: ({ data }) => data?.route
  })
  const { renderer } = adapter
  const engine = createGraphEngine<NodeData, EdgeData>({
    graph: toRawGraph(graph),
    renderer
  })
  adapter.attach(engine, map)
  engine.mount(overlay)

  function applySelection(selection: SelectionState) {
    engine.setInteractionState(
      selectionToInteractionRenderState(
        createSelectionState(selection),
        engine.getInteractionState()
      )
    )
  }
  function save(selection: SelectionState) {
    model.set('_selection', {
      nodes: selection.selectedNodeIds.map(String),
      edges: selection.selectedEdgeIds.map(String)
    })
    model.save_changes()
  }
  const selectionFromModel = () => {
    const { nodes, edges } = model.get('_selection')
    applySelection({ selectedNodeIds: nodes, selectedEdgeIds: edges })
  }

  const tooltip = document.createElement('div')
  tooltip.className = 'graphspotlight-tooltip'
  tooltip.hidden = true
  stage.append(tooltip)
  const input = adapter.attachInput({
    surface: overlay,
    callbacks: () => ({
      onSelectionChange: save,
      onHoverChange(target) {
        const item =
          target?.type === 'node'
            ? graph.nodes.find(({ id }) => id === target.nodeId)
            : target && graph.edges.find(({ id }) => id === target.edgeId)
        tooltip.textContent = item?.tooltip ?? ''
        tooltip.hidden = !item?.tooltip
      },
      onError: (error) => console.error('GraphSpotlight:', error)
    })
  })
  const moveTooltip = (event: PointerEvent) => {
    const area = stage.getBoundingClientRect()
    const x = event.clientX - area.left
    const y = event.clientY - area.top
    tooltip.style.left = `${Math.min(x + 12, area.width - 220)}px`
    tooltip.style.top = `${y + 16}px`
  }
  stage.addEventListener('pointermove', moveTooltip)

  const exploring = attachExploring(
    {
      engine,
      renderer,
      model,
      stage,
      toolbar,
      legend,
      timeline,
      events,
      table,
      select(selection) {
        applySelection(selection)
        save(selection)
        const [id] = selection.selectedNodeIds
        if (id !== undefined) focus([String(id)])
      }
    },
    options,
    getColors('default', 'light')
  )

  // The page keeps scrolling. The map only takes the wheel with a key.
  const keepWheel = (event: WheelEvent) => {
    if (!options.wheelZoom && !event.ctrlKey && !event.metaKey)
      event.stopPropagation()
  }
  stage.addEventListener('wheel', keepWheel, { capture: true })
  const keepKeys = (event: KeyboardEvent) => event.stopPropagation()
  stage.addEventListener('keydown', keepKeys)

  const placesOf = (ids?: readonly string[]) =>
    graph.nodes.flatMap(({ id, place }) =>
      place && (!ids || ids.includes(id)) ? [place] : []
    )
  function fit(duration = 0, ids?: readonly string[]) {
    const places = placesOf(ids)
    if (places.length === 0 || stage.clientWidth < 50) return
    const xs = places.map(([x]) => x!)
    const ys = places.map(([, y]) => y!)
    map.fitBounds(
      [
        [Math.min(...ys), Math.min(...xs)],
        [Math.max(...ys), Math.max(...xs)]
      ],
      {
        padding: [40, 40],
        maxZoom: ids
          ? Math.max(options.tiles ? CLOSEST : CLOSEST_TO_NODE, map.getZoom())
          : CLOSEST,
        animate: duration > 0,
        duration: duration / 1000
      }
    )
  }
  const focus = (ids: readonly string[]) => fit(400, ids)

  // The table comes on top, so that the graph keeps its room.
  function updateHeight() {
    root.style.height = `${options.height + exploring.extraHeight(options)}px`
  }

  function updateLook() {
    const mode = options.theme === 'auto' ? detectMode(el) : options.theme
    const colors = getColors(options.palette, mode)
    const color = createColorReader(colors)
    root.dataset.mode = mode
    paintFrame(root, options.palette, colors)
    updateHeight()
    stage.setAttribute(
      'aria-label',
      `${options.title || 'Map'}: ${graph.nodes.length} nodes and ${graph.edges.length} edges`
    )
    toolbar.update(graph, options)
    drawGround(colors)
    const large = graph.nodes.length > LARGE_NODES
    const rules: GraphStyleRules<NodeData, EdgeData> = {
      nodes: [
        {
          id: 'data',
          appearance: ({ data }) => ({
            node: defined({
              fill: color(data?.color, options.nodeColor),
              shape: data?.shape,
              radius: readRadius(
                data,
                options.hasSizes,
                large ? { ...MAP_RADIUS, default: 5 } : MAP_RADIUS
              )
            })
          })
        }
      ],
      edges: [
        {
          id: 'data',
          appearance({ data }) {
            const width = readWidth(data)
            return {
              edge: defined({
                stroke: color(data?.color, options.edgeColor),
                strokeWidth: width,
                strokeDash: readDash(data),
                arrow: width && !large ? { size: arrowSize(width) } : undefined
              })
            }
          }
        }
      ]
    }
    const theme = renderTheme(colors, large)
    engine.setTheme({
      ...theme,
      edge: { ...theme.edge, stroke: colors.near }
    })
    engine.setInteractionStyles(interactionStyles(colors))
    engine.setStyleRules(rules)
    exploring.update(options, colors)
  }

  function drawGround(colors: ReturnType<typeof getColors>) {
    const { tiles } = options
    drawnColors = colors
    const key = JSON.stringify([tiles, colors.surface, colors.edge])
    if (key === drawnGround) return
    drawnGround = key
    for (const layer of ground) layer.remove()
    const { water, land: earth, coast } = groundLook(colors)
    place.style.background = water
    // Tiles repeat the world on their own, shapes need a copy on each side.
    ground = tiles
      ? [L.tileLayer(tiles.url, { attribution: tiles.attribution })]
      : [-360, 0, 360].map((world) =>
          L.geoJSON(land as GeoJSON.Feature, {
            interactive: false,
            coordsToLatLng: ([longitude, latitude]) =>
              L.latLng(latitude!, longitude! + world),
            style: {
              color: coast,
              fillColor: earth,
              fillOpacity: 1,
              weight: 1
            },
            attribution: 'Natural Earth'
          })
        )
    for (const layer of ground) layer.addTo(map)
  }

  const picture = () =>
    exportMap({
      map,
      overlay,
      colors: drawnColors,
      look: groundLook(drawnColors),
      ...(!options.tiles && { land: land.geometry.coordinates.flat() })
    })
  /** Python writes the file, because it knows the folder of the notebook. */
  async function savePicture(id: number | undefined) {
    try {
      model.send?.({ type: 'saved', id, data: await picture() })
    } catch (error) {
      model.send?.({ type: 'saved', id, error: String(error) })
    }
  }

  function onData() {
    const before = graph
    graph = model.get('_graph')
    options = model.get('_options')
    engine.loadGraph(toRawGraph(graph))
    updateLook()
    selectionFromModel()
    showMessage()
    // The view of the person stays, unless it shows none of the nodes.
    if (placesOf().length > 0 && !before.nodes.some(({ place }) => place)) fit()
  }
  const onOptions = () => {
    options = model.get('_options')
    updateLook()
  }
  const onMessage = (content: {
    type?: string
    ids?: string[]
    id?: number
  }) => {
    if (content.type === 'focus') focus(content.ids ?? [])
    if (content.type === 'fit') fit(400)
    if (content.type === 'save') void savePicture(content.id)
  }
  const showMessage = () => {
    message.textContent =
      graph.nodes.length === 0 ? 'This graph has no nodes.' : ''
  }
  const stopWatching = watchMode(el, updateLook)
  model.on('change:_graph', onData)
  model.on('change:_options', onOptions)
  model.on('change:_selection', selectionFromModel)
  model.on('msg:custom', onMessage)

  updateLook()
  selectionFromModel()
  showMessage()
  // Notebooks create the output before it has a size.
  let isFitted = false
  const sizes = new ResizeObserver(() => {
    map.invalidateSize({ animate: false })
    if (isFitted || stage.clientWidth < 50) return
    isFitted = true
    fit()
  })
  sizes.observe(stage)

  return () => {
    sizes.disconnect()
    model.off('change:_graph', onData)
    model.off('change:_options', onOptions)
    model.off('change:_selection', selectionFromModel)
    model.off('msg:custom', onMessage)
    stopWatching()
    exploring.dispose()
    input.dispose()
    engine.destroy()
    adapter.dispose()
    map.remove()
    root.remove()
  }
}

const groundLook = ({ edge, surface, mode }: ReturnType<typeof getColors>) => ({
  water: mix(edge, surface, mode === 'dark' ? 0.3 : 0.28),
  land: surface,
  coast: mix(edge, surface, 0.7)
})

const toRawGraph = ({
  nodes,
  edges
}: GraphData): RawGraph<NodeData, EdgeData> => ({
  nodes: nodes.map((node) => ({ id: node.id, label: node.label, data: node })),
  edges: edges.map(({ id, source, target, directed, label, ...data }) => ({
    id,
    source,
    target,
    directed,
    data,
    ...(label && { label })
  }))
})

export default { render }
