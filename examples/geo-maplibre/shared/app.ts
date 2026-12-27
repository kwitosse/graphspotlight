import {
  Map as NativeMap,
  NavigationControl,
  setWorkerUrl,
  type StyleSpecification
} from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import {
  createSavedViewHistory,
  type GraphEngine,
  type SavedViewHistory
} from '@graphspotlight/engine'
import { fitBounds } from '@graphspotlight/renderer'
import {
  createSelectionState,
  type FocusTarget,
  type GraphResultListState,
  type SelectionState
} from '@graphspotlight/interactions'
import {
  createMapLibreAdapter,
  type MapLibreAdapter,
  type GeoInputHandle,
  type GeoSavedModeHandle,
  type GeoCluster
} from '@graphspotlight/adapter-maplibre/maplibre'
import {
  catalog,
  officeNetwork,
  nestedLocation,
  admitJson,
  admitCsv,
  ownJson,
  csvNodes,
  csvEdges,
  type ServiceData
} from './data'
import vanillaRecipe from '../recipes/vanilla/main.ts?raw'
import reactRecipe from '../recipes/react/main.tsx?raw'
import vanillaHtml from '../recipes/vanilla/index.html?raw'
import reactHtml from '../recipes/react/index.html?raw'
import recipeConfig from '../recipes/vite.config.ts?raw'
import recipePackage from '../recipes/package.json?raw'
import recipeNotices from '../recipes/THIRD_PARTY_NOTICES.txt?raw'
import recipeLicense from '../recipes/GRAPHORA-LICENSE.txt?raw'
import readinessRecipe from '../recipes/map-source-readiness.ts?raw'
import {
  isMapSourceError,
  observeMapSources,
  sourceExportMessage
} from '../recipes/map-source-readiness'
import { DemoShellRenderer } from '../../shared/demo-shell.js'
import { darkSnapshot } from '../../shared/demo-paint.js'
import { mountSchematicNeighbors } from './schematic-neighbors'
import '../../shared/plain-frame.css'
import './style.css'

export const theme = {
  node: { radius: 10, fill: '#126b86' },
  edge: { stroke: '#57798b', strokeWidth: 3 },
  label: { fontSize: 12, maxWidth: 74, maxLines: 2 }
}
const defaultCamera = {
  center: { longitude: 6, latitude: 51 },
  zoom: 4,
  padding: { top: 0, right: 0, bottom: 0, left: 0 }
}
const basemap = {
  providerId: 'openfreemap',
  styleId: 'positron',
  styleUrl: 'https://tiles.openfreemap.org/styles/positron'
}
const referenceGrid: StyleSpecification = {
  version: 8,
  projection: { type: 'mercator' },
  sources: {
    grid: {
      type: 'geojson',
      attribution: 'Local synthetic reference grid',
      data: {
        type: 'FeatureCollection',
        features: [
          ...[-10, 0, 10, 20, 30].map((x) => ({
            type: 'Feature' as const,
            properties: {},
            geometry: {
              type: 'LineString' as const,
              coordinates: [
                [x, 35],
                [x, 65]
              ]
            }
          })),
          ...[40, 45, 50, 55, 60].map((y) => ({
            type: 'Feature' as const,
            properties: {},
            geometry: {
              type: 'LineString' as const,
              coordinates: [
                [-20, y],
                [35, y]
              ]
            }
          }))
        ]
      }
    }
  },
  layers: [
    {
      id: 'background',
      type: 'background',
      paint: { 'background-color': '#edf1ea' }
    },
    {
      id: 'reference-grid',
      type: 'line',
      source: 'grid',
      paint: { 'line-color': '#c4d4cd', 'line-width': 1 }
    }
  ]
}

const embedded = document.documentElement.dataset.storybookEmbed !== undefined

export function createVisitorApp(
  root: HTMLElement,
  framework: 'Vanilla' | 'React'
) {
  root.classList.add('frame-page')
  root.innerHTML = `<header data-embed-hide class="demo-header"><div><span class="eyebrow">${framework} / Sample data</span><h1>Show a network on a map</h1><p>Seven fictional services mapped across Europe.</p></div></header>
  <div class="toolbar frame-toolbar" aria-label="Presentation"><button id="mode" aria-describedby="mode-availability">Show topology</button><button id="fit" data-embed-hide aria-describedby="camera-availability">Fit locations</button><button id="reset" data-embed-hide aria-describedby="camera-availability">Reset map</button></div><p data-embed-hide id="mode-availability"></p><p data-embed-hide id="camera-availability"></p>
  <div class="layout frame-stage"><section class="panel sources" data-embed-hide><h2>Services and connections</h2><label for="search">Search services</label><input id="search" type="search" maxlength="200" placeholder="Try Berlin or queue"><div id="results"></div><p id="selection" class="selection">No selection</p><section id="details" hidden aria-label="Source details"><h2>Source details</h2><div id="detail-content"></div><p id="location-status"></p><p id="focus-availability"></p><button id="focus" aria-describedby="focus-availability location-status">Focus location</button> <button id="close">Close details</button></section></section>
  <section class="panel frame-stage"><h2 id="scene-title" data-embed-hide>Service locations</h2><div id="scene" class="scene demo-stage frame-graph"><div id="overlay" class="overlay"></div><div id="schematic-neighbors" class="schematic-neighbors" hidden></div></div><p data-embed-hide id="basemap-status" role="status">Loading OpenFreeMap…</p><label class="cluster-toggle"><input type="checkbox" id="cluster-toggle"> Group nearby locations</label><p id="cluster-note" data-embed-hide>Groups are a map presentation: counts summarize the original services, which stay unchanged and searchable.</p><div data-embed-hide id="cluster-list" class="toolbar" aria-label="Location groups"></div><label class="cluster-toggle" data-embed-hide><input type="checkbox" id="schematic-toggle" aria-describedby="schematic-note"> Show neighbors without a location</label><p id="schematic-note" data-embed-hide></p><div data-embed-hide class="toolbar" aria-label="Saved views"><button id="record" aria-describedby="capture-availability">Record view</button><button id="bookmark" aria-describedby="capture-availability">Bookmark</button><button id="restore" aria-describedby="restore-availability">Restore bookmark</button><button id="back" aria-describedby="back-availability">Back</button><button id="forward" aria-describedby="forward-availability">Forward</button></div><p data-embed-hide id="capture-availability"></p><p data-embed-hide><span id="back-availability"></span> <span id="forward-availability"></span> <span id="restore-availability"></span></p><div id="attribution" data-embed-hide>Fictional service data by GraphSpotlight · MapLibre GL JS (BSD-3-Clause). Geographic lines are schematic.</div><p data-embed-hide id="status" role="status">Preparing map…</p><p data-embed-hide id="saved-status" role="status">Record meaningful views explicitly; back/forward visits those records.</p><div data-embed-hide class="toolbar" aria-label="Export"><button id="export-map" aria-describedby="export-availability">Export map image (PNG)</button></div><p data-embed-hide id="export-availability"></p><p data-embed-hide id="export-status" role="status"></p><p data-embed-hide>Map image export contains the basemap, graph, the basemap provider attribution and the attribution above. Source IDs and topology coordinates stay unchanged by map navigation.</p></section></div>
  <nav data-embed-hide aria-label="Learn and reuse"><a href="../../docs/guides/geographic-infrastructure.html">Task & own-data guide</a><a href="../../docs/api/reference/modules/_graphspotlight_adapter-maplibre.maplibre.html">Public adapter API</a><a href="../../vanilla/csv-import/index.html">Import your JSON / CSV / TSV</a><a href="../source.tar" download>Download complete example workspace</a></nav>
  <details data-embed-hide class="panel own-data"><summary>Use your own data</summary><p>Use the existing import playground for uploads and column mapping. This bounded handoff accepts its canonical JSON or the explicitly documented CSV columns. Admission failures keep the current scene and view.</p><label for="preset">Example input</label><select id="preset"><option value="json">Nested business JSON</option><option value="csv">Mapped CSV strings</option></select><button id="fill">Fill in example</button><label for="nodes">Graph JSON or nodes CSV</label><textarea id="nodes" spellcheck="false"></textarea><label for="edges">Edges CSV (CSV mode only)</label><textarea id="edges" spellcheck="false"></textarea><button id="load">Validate & load</button><button id="catalog">Restore sample data</button><p id="admission" role="status">Nothing published from this form.</p></details><details data-embed-hide class="panel own-data"><summary>Copy the code</summary><p>Create every file below at its shown path, then install dependencies and run npm run build. The SDK version placeholders identify this repository artifact; use matching published versions or locally packed Graphora packages. Supply your own public/graph.json (Vanilla) or public/nodes.csv and public/edges.csv (React). Keep the complete emitted worker, CSS and license assets. Source files contain no business data or credentials.</p><label for="recipe-file">Files</label><select id="recipe-file"></select><button id="copy-recipe">Copy selected file</button><button id="copy-bundle">Copy complete file bundle (JSON)</button><pre id="recipe-source" style="white-space:pre-wrap;overflow-wrap:anywhere"></pre><p id="recipe-status" role="status"></p></details>`
  const element = <T extends HTMLElement = HTMLElement>(id: string) =>
    root.querySelector<T>(`#${id}`)!
  // In the Storybook frame both controls share the toolbar.
  // It opens with nearby offices already grouped.
  if (embedded) {
    root
      .querySelector('[aria-label="Presentation"]')!
      .append(root.querySelector('.cluster-toggle')!)
    root.querySelector<HTMLInputElement>('#cluster-toggle')!.checked = true
  }
  const initialCamera = {
    ...defaultCamera,
    zoom: element('scene').clientWidth < 500 ? 3 : 4,
    ...(embedded && {
      center: { longitude: 7.6, latitude: 49.7 },
      zoom: element('scene').clientWidth < 500 ? 3.9 : 4.9
    })
  }
  const events = new AbortController()
  const listen = (id: string, type: string, callback: EventListener) =>
    element(id).addEventListener(type, callback, { signal: events.signal })
  let map: NativeMap | null = null
  let sourceObserver: ReturnType<typeof observeMapSources> | undefined
  let mapFailed = false
  const basemapStatus = element('basemap-status')
  setWorkerUrl(workerUrl)
  try {
    map = new NativeMap({
      container: element('scene'),
      center: [initialCamera.center.longitude, initialCamera.center.latitude],
      zoom: initialCamera.zoom,
      renderWorldCopies: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false
    })
    map.touchZoomRotate.disableRotation()
    map.keyboard.disableRotation()
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    const nativeMap = map
    const sources = observeMapSources(nativeMap, () =>
      queueMicrotask(() => {
        if (!events.signal.aborted) updateControls()
      })
    )
    sourceObserver = sources
    let basemapLoaded = false
    let usingReferenceGrid = false
    nativeMap.once('load', () => {
      basemapLoaded = true
      if (!usingReferenceGrid && sources.read(nativeMap) !== 'failed')
        basemapStatus.textContent = ''
    })
    nativeMap.on('error', (event) => {
      if (mapFailed) return
      // This is the startup error emitted by the pinned MapLibre worker actor.
      if (event.error.message.startsWith('Worker failed to load.')) {
        mapFailed = true
        queueMicrotask(() => {
          if (events.signal.aborted) return
          showTopology()
          updateControls()
          element('status').textContent =
            'Map unavailable. Source results and topology remain available.'
          basemapStatus.textContent =
            'The map renderer could not load. Showing the source topology.'
        })
      } else if (isMapSourceError(event)) {
        basemapStatus.textContent = 'Some map sources are unavailable.'
      } else if (!basemapLoaded && !usingReferenceGrid) {
        usingReferenceGrid = true
        basemapStatus.textContent =
          'OpenFreeMap unavailable. Showing the local reference grid.'
        sources.loadStyle(referenceGrid)
      } else if (!usingReferenceGrid) {
        basemapStatus.textContent =
          'Some OpenFreeMap resources are unavailable.'
      }
    })
    sources.loadStyle(basemap.styleUrl, {
      transformStyle: (_previous, style) => ({
        ...style,
        projection: { type: 'mercator' }
      })
    })
  } catch {
    sourceObserver?.dispose()
    map?.remove()
    map = null
    mapFailed = true
    basemapStatus.textContent =
      'The map renderer could not load. Showing the source topology.'
    element('status').textContent =
      'Map unavailable. Source results and topology remain available.'
  }
  // Append after MapLibre establishes its native surfaces; all forms stay outside them.
  const overlay = element('overlay')
  element('scene').append(overlay, element('schematic-neighbors'))
  let current: {
    engine: GraphEngine<ServiceData>
    geo: MapLibreAdapter<ServiceData> | null
    input: GeoInputHandle<ServiceData> | null
    mode: GeoSavedModeHandle<ServiceData> | null
    history: SavedViewHistory
    schematic: ReturnType<typeof mountSchematicNeighbors<ServiceData>> | null
    dispose(): void
  } | null = null
  let selection = createSelectionState(),
    target: FocusTarget = null,
    invoker: HTMLElement | null = null
  let pending: MapLibreAdapter<ServiceData> | null = null
  let exporting = false
  let retired = false
  let presentRows: (value: GraphResultListState) => void = () => {}
  let presentSelection: (value: SelectionState) => void = () => {}
  let publishGraph: ((value: typeof catalog) => void) | null = null
  let pendingSave: {
    owner: GraphEngine<ServiceData>
    action: (history: SavedViewHistory) => unknown
  } | null = null
  let clusterSignature = ''
  /** Fit a group now, or once the moving map publishes its next ready frame. */
  function expandCluster(id: string) {
    const geo = current?.geo
    if (!geo) return
    const attempt = () => {
      const state = geo.getState()
      if (state.status !== 'ready') return false
      if (!state.clusters.some((item) => item.id === id)) {
        element('status').textContent =
          'That group changed while the map moved. Choose an updated group.'
        return true
      }
      geo.fitGeoCluster(id)
      return true
    }
    try {
      if (attempt()) return
    } catch {
      /* The frame advanced between the state read and the fit; wait below. */
    }
    const off = geo.subscribe(() => {
      try {
        if (attempt()) off()
      } catch {
        /* Keep waiting for a current frame. */
      }
    })
  }
  function renderClusters(clusters: readonly GeoCluster[]) {
    const list = element('cluster-list'),
      geo = current?.geo
    const signature = JSON.stringify(
      clusters.map((cluster) => [cluster.id, cluster.count])
    )
    if (signature === clusterSignature) {
      for (const button of Array.from(
        list.querySelectorAll<HTMLButtonElement>('button[data-cluster-id]')
      )) {
        const cluster = clusters.find(
          (item) => item.id === button.dataset.clusterId
        )
        try {
          const point = cluster && geo?.projectGeo(cluster.anchor)
          if (point) {
            button.dataset.x = String(point.x)
            button.dataset.y = String(point.y)
          }
        } catch {
          /* Diagnostic position only. */
        }
      }
      return
    }
    clusterSignature = signature
    list.replaceChildren()
    for (const cluster of clusters) {
      if (cluster.spiderfied) continue
      const button = document.createElement('button')
      const names = cluster.members
        .map((id) => current?.engine.store.getNode(id)?.label ?? String(id))
        .join(', ')
      button.textContent = `Expand group of ${cluster.count}: ${names}`
      button.dataset.clusterId = cluster.id
      try {
        const point = geo?.projectGeo(cluster.anchor)
        if (point) {
          button.dataset.x = String(point.x)
          button.dataset.y = String(point.y)
        }
      } catch {
        /* Position is a test/diagnostic convenience only. */
      }
      button.addEventListener('click', () => expandCluster(cluster.id), {
        signal: events.signal
      })
      list.append(button)
    }
  }
  function updateControls() {
    const geoMode = current?.mode?.getMode() === 'geo'
    element('scene').classList.toggle('topology', !geoMode)
    element('scene-title').textContent = geoMode
      ? 'Service locations'
      : 'Same source topology'
    element('mode').textContent = geoMode ? 'Show topology' : 'Show map'
    element<HTMLButtonElement>('mode').disabled =
      mapFailed || (!geoMode && !map?.isStyleLoaded())
    for (const id of ['fit', 'reset'])
      element<HTMLButtonElement>(id).disabled =
        !geoMode || !map?.isStyleLoaded()
    element('mode-availability').textContent = mapFailed
      ? 'Show map unavailable: the map could not start. Use source results and topology.'
      : !geoMode && !map?.isStyleLoaded()
        ? 'Show map unavailable while the map style loads.'
        : ''
    element('camera-availability').textContent = mapFailed
      ? 'Fit locations and Reset map unavailable: the map could not start. Use source results and topology.'
      : !geoMode
        ? 'Fit locations and Reset map require map mode. Choose Show map first.'
        : !map?.isStyleLoaded()
          ? 'Fit locations and Reset map are unavailable while the map style loads.'
          : ''
    const selectedTarget = target
    const anchor =
      selectedTarget?.type === 'node'
        ? current?.geo
            ?.getState()
            .anchors?.nodes.find(
              (item) => item.key === String(selectedTarget.nodeId)
            )
        : null
    element<HTMLButtonElement>('focus').disabled =
      !geoMode || anchor?.status !== 'valid'
    element('focus-availability').textContent = mapFailed
      ? 'Focus location unavailable: the map could not start. Use source details and topology.'
      : !geoMode
        ? 'Focus location requires map mode. Choose Show map first.'
        : anchor?.status !== 'valid'
          ? 'Focus location requires a selected service with a usable location.'
          : ''
    element('location-status').textContent =
      target?.type === 'edge'
        ? 'Relationship endpoints retain their original identities. Lines are schematic, not geographic routes.'
        : anchor?.status === 'valid'
          ? 'Usable location. Focus explicitly moves the map.'
          : `Location unavailable: ${anchor?.status ?? 'map unavailable'}. Source and topology remain reachable.`
    const canCapture = !geoMode || map?.isStyleLoaded() === true
    for (const id of ['record', 'bookmark'])
      element<HTMLButtonElement>(id).disabled = !canCapture
    element('capture-availability').textContent = canCapture
      ? ''
      : 'Record view and Bookmark are unavailable while the map style loads.'
    const schematicToggle = element<HTMLInputElement>('schematic-toggle')
    schematicToggle.disabled = !geoMode
    const schematicEnabled = geoMode && schematicToggle.checked
    current?.schematic?.update(schematicEnabled)
    const exportCapability = current?.geo?.getCompositeExportCapability()
    const canExport =
      geoMode &&
      !schematicEnabled &&
      !exporting &&
      exportCapability?.status === 'available'
    element<HTMLButtonElement>('export-map').disabled = !canExport
    element('export-availability').textContent = mapFailed
      ? 'Map image export unavailable: the map could not start.'
      : !geoMode
        ? 'Map image export requires map mode. A topology image would not contain the map.'
        : schematicEnabled
          ? 'Map image export is unavailable while schematic neighbors are enabled. Turn them off to export the geographic scene.'
          : exporting
            ? 'Map image export in progress.'
            : exportCapability?.status === 'available'
              ? ''
              : (sourceExportMessage(exportCapability) ??
                'Map image export is unavailable until the map and graph show the same current frame.')
    const history = current?.history.getState()
    element<HTMLButtonElement>('back').disabled = !history?.canBack
    element<HTMLButtonElement>('forward').disabled = !history?.canForward
    element<HTMLButtonElement>('restore').disabled =
      !current?.history.getBookmarks().length
    const noRecords = !history?.entries.length
    element('back-availability').textContent = history?.canBack
      ? ''
      : noRecords
        ? 'Back unavailable: record a view first.'
        : 'Back unavailable: this is the first recorded checkpoint.'
    element('forward-availability').textContent = history?.canForward
      ? ''
      : noRecords
        ? 'Forward unavailable: record a view first.'
        : 'Forward unavailable: this is the latest recorded checkpoint.'
    element('restore-availability').textContent =
      current?.history.getBookmarks().length
        ? ''
        : 'Restore bookmark unavailable: bookmark a view first.'
  }
  function showDetails(value: Exclude<FocusTarget, null>) {
    if (!current) return
    target = value
    if (!element('details').contains(document.activeElement))
      invoker =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null
    const store = current.engine.store
    if (value.type === 'node') {
      const node = store.getNode(value.nodeId)
      const relationships = store
        .snapshot()
        .edges.filter(
          (edge) =>
            String(edge.source) === String(value.nodeId) ||
            String(edge.target) === String(value.nodeId)
        )
      element('detail-content').textContent =
        `${node?.label ?? 'Service'} · original ID ${JSON.stringify(node?.id)}\n${node?.data?.service ?? ''}\n${relationships.map((edge) => `${edge.label ?? 'Relationship'} [${JSON.stringify(edge.id)}]: ${store.getNode(edge.source)?.label} → ${store.getNode(edge.target)?.label}`).join('\n')}`
    } else {
      const edge = store.getEdge(value.edgeId)
      element('detail-content').textContent =
        `${edge?.label ?? 'Relationship'} · original ID ${JSON.stringify(edge?.id)}\n${edge ? `${store.getNode(edge.source)?.label} [${JSON.stringify(edge.source)}] → ${store.getNode(edge.target)?.label} [${JSON.stringify(edge.target)}]` : ''}`
    }
    element('details').hidden = false
    updateControls()
  }
  function select(value: SelectionState) {
    selection = value
    presentSelection(value)
    element('selection').textContent =
      `Source selection · nodes ${JSON.stringify(value.selectedNodeIds)} · relationships ${JSON.stringify(value.selectedEdgeIds)}`
  }
  function activate(value: Exclude<FocusTarget, null>) {
    if (current?.input && current.mode?.getMode() === 'geo')
      current.input.activate(value, { origin: 'companion' })
    else {
      select(
        createSelectionState(
          value.type === 'node'
            ? { selectedNodeIds: [value.nodeId] }
            : { selectedEdgeIds: [value.edgeId] }
        )
      )
      if (current)
        current.engine.setInteractionState({
          ...current.engine.getInteractionState(),
          ...selection
        })
      showDetails(value)
    }
  }
  function refreshRows() {
    if (!current || current.engine.getDiagnostics().runtime.destroyed) return
    if (current.input)
      presentRows(
        current.input.getResults({
          query: element<HTMLInputElement>('search').value,
          nodeText: (node) => node.data?.service ?? ''
        })
      )
    else {
      const query = element<HTMLInputElement>('search').value.toLowerCase()
      const rows: {
        key: string
        target: Exclude<FocusTarget, null>
        label: string
        description: string
        available: boolean
        unavailableReason: null
      }[] = current.engine.store
        .snapshot()
        .nodes.filter((node) =>
          `${node.label} ${node.id}`.toLowerCase().includes(query)
        )
        .map((node) => ({
          key: String(node.id),
          target: { type: 'node' as const, nodeId: node.id },
          label: node.label ?? String(node.id),
          description: `Source ID ${JSON.stringify(node.id)} · map unavailable`,
          available: true,
          unavailableReason: null
        }))
      for (const edge of current.engine.store.snapshot().edges) {
        if (`${edge.label} ${edge.id}`.toLowerCase().includes(query))
          rows.push({
            key: 'edge:' + String(edge.id),
            target: { type: 'edge', edgeId: edge.id },
            label: edge.label ?? String(edge.id),
            description: 'Original relationship · map unavailable',
            available: true,
            unavailableReason: null
          })
      }
      presentRows({
        status: rows.length ? 'ready' : 'empty',
        message: `${rows.length} source services`,
        rows
      })
    }
  }
  function fitTopology(engine: GraphEngine<ServiceData>) {
    const viewport = engine.getViewport()
    if (viewport.width <= 120 || viewport.height <= 60) return
    engine.setViewport(
      fitBounds(viewport, engine.store.getBounds(), {
        padding: embedded
          ? { left: 40, right: 40, top: 40, bottom: 100 }
          : { left: 58, right: 58, top: 24, bottom: 35 }
      })
    )
  }
  function rendererFactory() {
    pending = map
      ? createMapLibreAdapter<ServiceData>({
          binding: { id: 'service-location-v1', read: nestedLocation },
          getCompositeSourceReadiness: sourceObserver?.read,
          createRenderer: ({ pixelRatio }) =>
            new DemoShellRenderer<ServiceData>({ pixelRatio }, (snapshot) =>
              snapshot.theme.backgroundColor === 'rgba(0,0,0,0)'
                ? snapshot
                : darkSnapshot(snapshot)
            ),
          ...(root.querySelector<HTMLInputElement>('#cluster-toggle')?.checked
            ? { clustering: { radiusPx: embedded ? 70 : 44 } }
            : {})
        })
      : null
    return pending?.renderer ?? new DemoShellRenderer<ServiceData>()
  }
  function install(engine: GraphEngine<ServiceData>, surface: HTMLElement) {
    // React runs a waiting onReady while it unmounts a page that closes early.
    if (retired) return
    current?.dispose()
    engine.setStyleRules({
      edges: [
        {
          id: 'source-relationship-labels',
          appearance: { label: { visible: false } }
        }
      ]
    })
    const geo = pending,
      attachment = map && geo ? geo.attach(engine, map) : null
    const input =
      geo?.attachInput({
        surface,
        ...(framework === 'React' ? { selection: () => selection } : {}),
        callbacks: () => ({
          onSelectionChange: select,
          onActivate: showDetails,
          onError: () => {
            element('status').textContent =
              'Map input unavailable. Source results remain available.'
          }
        })
      }) ?? null
    const mode =
      geo?.attachSavedMode({
        sourceScopeId: 'visitor-catalog',
        providerId: basemap.providerId,
        styleId: basemap.styleId,
        bindingId: 'service-location-v1',
        initialCamera
      }) ?? null
    const history = createSavedViewHistory(
      engine,
      mode ? { presentationCodec: mode.codec } : {}
    )
    const schematic =
      geo &&
      mountSchematicNeighbors(
        element('schematic-neighbors'),
        element('schematic-note'),
        engine,
        geo,
        (nodeId) => activate({ type: 'node', nodeId })
      )
    const offGeo = geo?.subscribe((state) => {
      if (current?.engine !== engine) return
      element('status').textContent =
        mode?.getMode() === 'geo'
          ? `Map ${state.status}. Search includes all original services, including unavailable locations.`
          : 'Topology: original source coordinates and selection.'
      refreshRows()
      updateControls()
      // Between frames of a moving map the state is briefly 'waiting'; keep the
      // last ready group list so focus and keyboard activation stay stable.
      if (state.status === 'ready') renderClusters(state.clusters)
      else if (state.status !== 'waiting') renderClusters([])
      const requested = pendingSave
      if (state.status === 'ready' && requested?.owner === engine)
        queueMicrotask(() => {
          if (pendingSave !== requested || current?.engine !== requested.owner)
            return
          pendingSave = null
          saved(requested.action)
        })
    })
    const offGraph = engine.on('graph:changed', refreshRows)
    const offView = engine.onLifecycle('view:changed', refreshRows)
    let topologyFrame = 0
    let sceneWidth = surface.clientWidth
    let sceneHeight = surface.clientHeight
    const topologyResize = new ResizeObserver(() => {
      const width = surface.clientWidth,
        height = surface.clientHeight
      if (width === sceneWidth && height === sceneHeight) return
      sceneWidth = width
      sceneHeight = height
      cancelAnimationFrame(topologyFrame)
      topologyFrame = requestAnimationFrame(() => {
        if (mode?.getMode() !== 'geo') fitTopology(engine)
      })
    })
    topologyResize.observe(surface)
    if (mode?.getMode() !== 'geo') fitTopology(engine)
    current = {
      engine,
      geo,
      input,
      mode,
      history,
      schematic,
      dispose() {
        schematic?.dispose()
        topologyResize.disconnect()
        cancelAnimationFrame(topologyFrame)
        offGeo?.()
        offGraph()
        offView()
        mode?.dispose()
        input?.dispose()
        attachment?.dispose()
        geo?.dispose()
      }
    }
    if (mapFailed) showTopology()
    refreshRows()
    updateControls()
  }
  function saved(action: (history: SavedViewHistory) => unknown) {
    if (!current) return
    if (
      current.mode?.getMode() === 'geo' &&
      current.geo?.getState().status !== 'ready'
    ) {
      pendingSave = { owner: current.engine, action }
      element('saved-status').textContent =
        'Waiting for the map frame to settle for this requested view action.'
      return
    }
    try {
      const result = action(current.history)
      if (result && typeof result === 'object' && 'state' in result) {
        const state = current.engine.getInteractionState()
        select(
          createSelectionState({
            selectedNodeIds: state.selectedNodeIds,
            selectedEdgeIds: state.selectedEdgeIds
          })
        )
        target = state.selectedNodeIds.length
          ? { type: 'node', nodeId: state.selectedNodeIds[0] }
          : state.selectedEdgeIds.length
            ? { type: 'edge', edgeId: state.selectedEdgeIds[0] }
            : null
        if (target) showDetails(target)
        else element('details').hidden = true
      }
      element('saved-status').textContent =
        `View action complete. ${current.history.getState().entries.length} recorded checkpoints preserve source selection, mode and camera.`
      updateControls()
      refreshRows()
    } catch {
      element('saved-status').textContent =
        'View action unavailable for the current source or camera. Record a ready view and retry.'
    }
  }
  function showTopology() {
    if (current?.mode?.getMode() !== 'geo') return
    pendingSave = null
    current.mode.setMode('topology')
    // Geo owns renderer sizing until its first native frame. Switching
    // earlier must still size the topology canvas from the Engine viewport.
    const { width, height } = current.engine.getViewport()
    current.geo?.renderer.resize({ width, height })
    current.engine.invalidateRender()
    fitTopology(current.engine)
  }
  listen('search', 'input', refreshRows)
  listen('mode', 'click', () => {
    if (!current?.mode || mapFailed) return
    pendingSave = null
    try {
      if (current.mode.getMode() === 'geo') showTopology()
      else current.mode.setMode('geo')
    } catch {
      element('status').textContent =
        'Map is preparing its style. Source and topology remain available.'
    }
    updateControls()
    refreshRows()
  })
  function cameraAction(action: () => void) {
    if (!current || current.mode?.getMode() !== 'geo') return
    if (!map?.isStyleLoaded()) {
      element('status').textContent =
        'Map is preparing its style. Source and topology remain available.'
      return
    }
    try {
      action()
    } catch {
      element('status').textContent =
        'Camera action unavailable for this geographic view. Source and topology remain unchanged; try a usable source location.'
    }
  }
  listen('fit', 'click', () =>
    cameraAction(() => {
      const anchors =
        current?.geo
          ?.getState()
          .anchors?.nodes.filter((item) => item.status === 'valid') ?? []
      const coords = anchors.flatMap((item) =>
        item.status === 'valid' ? [item] : []
      )
      if (
        coords.length &&
        Math.max(...coords.map((x) => x.longitude)) -
          Math.min(...coords.map((x) => x.longitude)) >=
          180
      ) {
        element('status').textContent =
          'Fit unavailable: these locations span a dateline or half-world boundary. Focus an individual location; source and camera remain unchanged.'
        return
      }
      if (coords.length)
        current?.geo?.fitGeoBounds(
          {
            west: Math.min(...coords.map((x) => x.longitude)),
            east: Math.max(...coords.map((x) => x.longitude)),
            south: Math.min(...coords.map((x) => x.latitude)),
            north: Math.max(...coords.map((x) => x.latitude))
          },
          { padding: 55, duration: 0 }
        )
    })
  )
  listen('reset', 'click', () =>
    cameraAction(() => {
      current?.mode?.resetGeo()
    })
  )
  listen('focus', 'click', () =>
    cameraAction(() => {
      if (target?.type === 'node')
        current?.geo?.focusGeo({ nodeId: target.nodeId }, { duration: 0 })
    })
  )
  listen('close', 'click', () => {
    const owned = element('details').contains(document.activeElement)
    element('details').hidden = true
    if (owned && invoker?.isConnected) invoker.focus()
  })
  listen('cluster-toggle', 'change', () => {
    const on = element<HTMLInputElement>('cluster-toggle').checked
    current?.geo?.setClustering(on ? { radiusPx: embedded ? 70 : 44 } : null)
    if (!on) renderClusters([])
  })
  listen('schematic-toggle', 'change', updateControls)
  listen('export-map', 'click', () => {
    const geo = current?.geo
    if (
      !geo ||
      exporting ||
      element<HTMLInputElement>('schematic-toggle').checked
    )
      return
    exporting = true
    updateControls()
    element('export-status').textContent = 'Exporting map image…'
    geo
      // Basemap provider credits come from the style; the page's own line is appended.
      .exportComposite({
        additionalAttribution: [element('attribution').textContent ?? ''],
        signal: events.signal
      })
      .then(
        (image) => {
          if (events.signal.aborted) return
          const link = document.createElement('a')
          link.href = image.dataUrl
          link.download = 'graphora-service-locations.png'
          link.click()
          element('export-status').textContent =
            `Exported ${image.displayWidth}×${image.displayHeight} map image with basemap, graph and attribution (${image.attribution.join(' · ')}).` +
            (image.omittedLayerIds?.length
              ? ` Not included: ${image.omittedLayerIds.join(', ')}.`
              : '')
        },
        (error: unknown) => {
          if (events.signal.aborted) return
          element('export-status').textContent =
            `Map image export failed (${error instanceof Error ? error.message : 'unknown'}). The map and graph were not changed.`
        }
      )
      .finally(() => {
        exporting = false
        if (!events.signal.aborted) updateControls()
      })
  })
  listen('record', 'click', () => saved((history) => history.record()))
  listen('bookmark', 'click', () =>
    saved((history) => history.bookmark('service-view'))
  )
  listen('restore', 'click', () =>
    saved((history) => history.restoreBookmark('service-view'))
  )
  listen('back', 'click', () => saved((history) => history.back()))
  listen('forward', 'click', () => saved((history) => history.forward()))
  const fill = () => {
    const csv = element<HTMLSelectElement>('preset').value === 'csv'
    element<HTMLTextAreaElement>('nodes').value = csv ? csvNodes : ownJson
    element<HTMLTextAreaElement>('edges').value = csv ? csvEdges : ''
  }
  listen('fill', 'click', fill)
  listen('preset', 'change', fill)
  fill()
  function publish(graph: typeof catalog) {
    if (!current) return
    pendingSave = null
    current.schematic?.clear()
    // Parsers and coordinate conversion complete before any engine or React state publication.
    if (publishGraph) publishGraph(graph)
    else current.engine.loadGraph(graph)
    current.history = createSavedViewHistory(
      current.engine,
      current.mode ? { presentationCodec: current.mode.codec } : {}
    )
    element('saved-status').textContent =
      'New source published. Previous checkpoints and bookmarks cleared.'
    select(createSelectionState())
    current.engine.setInteractionState({
      ...current.engine.getInteractionState(),
      ...selection
    })
    target = null
    element('details').hidden = true
    element('admission').textContent =
      `Published ${graph.nodes.length} original services atomically. Map camera retained; use Fit locations explicitly.`
    refreshRows()
    updateControls()
  }
  listen('load', 'click', () => {
    try {
      publish(
        element<HTMLSelectElement>('preset').value === 'csv'
          ? admitCsv(
              element<HTMLTextAreaElement>('nodes').value,
              element<HTMLTextAreaElement>('edges').value
            )
          : admitJson(element<HTMLTextAreaElement>('nodes').value)
      )
    } catch (error) {
      element('admission').textContent =
        `Rejected; current view retained. ${error instanceof Error ? error.message.slice(0, 1000) : 'Invalid input.'}`
    }
  })
  listen('catalog', 'click', () => publish(catalog))
  const recipeFiles: Record<string, string> = {
    'package.json': recipePackage,
    'vite.config.ts': recipeConfig,
    'index.html': framework === 'React' ? reactHtml : vanillaHtml,
    [framework === 'React' ? 'main.tsx' : 'main.ts']:
      framework === 'React' ? reactRecipe : vanillaRecipe,
    'map-source-readiness.ts': readinessRecipe,
    'public/THIRD_PARTY_NOTICES.txt': recipeNotices,
    'public/GRAPHORA-LICENSE.txt': recipeLicense
  }
  const selector = element<HTMLSelectElement>('recipe-file')
  for (const filename of Object.keys(recipeFiles)) {
    const option = document.createElement('option')
    option.value = filename
    option.textContent = filename
    selector.append(option)
  }
  const showRecipe = () => {
    element('recipe-source').textContent = recipeFiles[selector.value]
  }
  selector.value = framework === 'React' ? 'main.tsx' : 'main.ts'
  showRecipe()
  listen('recipe-file', 'change', showRecipe)
  listen('copy-bundle', 'click', async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(recipeFiles, null, 2))
      element('recipe-status').textContent =
        'Copied complete file bundle. Create files at these paths and supply local data before building.'
    } catch {
      element('recipe-status').textContent =
        'Clipboard unavailable. Copy each file from the source selector.'
    }
  })
  listen('copy-recipe', 'click', async () => {
    try {
      await navigator.clipboard.writeText(recipeFiles[selector.value])
      element('recipe-status').textContent =
        'Copied selected consumer file. Create every file shown before building.'
    } catch {
      element('recipe-status').textContent =
        'Select and copy the source below; clipboard access is unavailable.'
    }
  })
  map?.on('styledata', updateControls)
  map?.on('load', updateControls)
  return {
    overlay,
    results: element('results'),
    graph: embedded ? officeNetwork : catalog,
    theme,
    rendererFactory,
    install,
    activate,
    select,
    setPresenters(
      rows: typeof presentRows,
      selected: typeof presentSelection,
      graph?: typeof publishGraph
    ) {
      presentRows = rows
      presentSelection = selected
      publishGraph = graph ?? null
      refreshRows()
    },
    retire() {
      retired = true
      pendingSave = null
      current?.dispose()
      current = null
    },
    inspect() {
      return {
        engine: current?.engine,
        geo: current?.geo,
        map,
        selection,
        mode: current?.mode?.getMode()
      }
    },
    dispose() {
      pendingSave = null
      events.abort()
      current?.dispose()
      current = null
      sourceObserver?.dispose()
      map?.remove()
      root.replaceChildren()
    }
  }
}
