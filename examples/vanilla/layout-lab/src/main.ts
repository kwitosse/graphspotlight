import {
  createExampleStateLayer,
  exampleInteractionStyles
} from '../../../shared/graph-state-recipe.js'
import { createNeighborLoader, snapshotToRawGraph } from '@graphspotlight/core'
import {
  createGraphEngine,
  type GraphLayoutPreviewHandle
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { createViewport, fitBounds } from '@graphspotlight/renderer'
import {
  createLabComparison,
  initialLabGraph,
  labModeLabels,
  labCardStyles,
  labPreviewOptions,
  labTheme,
  neighborPage,
  type LabComparison,
  type LabMode,
  type LabSettings
} from './recipe.js'
import { attachLabSource, type LabRecipeInput } from './source.js'
import { explainAvailability } from '../../../shared/action-availability.js'
import {
  labActionLabels,
  labAvailability,
  type LabAction
} from './availability.js'
import {
  labProfileIds,
  labProfiles,
  matchLabProfile,
  type LabProfileId
} from './profiles.js'
import { DemoShellRenderer } from '../../../shared/demo-shell.js'
import './style.css'

const element = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T
const graph = element('graph')
const status = element('status')
const comparison = element('comparison')
const anchor = element<HTMLSelectElement>('anchor')
const theme = element<HTMLSelectElement>('lab-theme')
const note = element('anchor-connections')
const dark = () => theme.value === 'dark'
const mode = element<HTMLSelectElement>('mode')
const pin = element<HTMLInputElement>('pin')
const grow = element<HTMLInputElement>('grow')
const load = element<HTMLButtonElement>('load')
const apply = element<HTMLButtonElement>('apply')
const discard = element<HTMLButtonElement>('discard')
const reset = element<HTMLButtonElement>('reset')
const preview = element<HTMLButtonElement>('preview')
const profile = element<HTMLSelectElement>('profile')
const region = element<HTMLSelectElement>('region')
const spacing = element<HTMLSelectElement>('spacing')
const axes = element<HTMLSelectElement>('axes')
const actions: Record<LabAction, HTMLButtonElement> = {
  load,
  reset,
  preview,
  apply,
  discard
}
const lifetime = new AbortController()
const listeners = { signal: lifetime.signal }
const pins = new Set<string>()
const renderer = new DemoShellRenderer({
  labels: { mode: 'placement', minZoom: 0, collisionPadding: 2 }
})
const engine = createGraphEngine({
  graph: initialLabGraph(),
  renderer,
  theme: { ...labTheme, backgroundColor: 'transparent' },
  interactionStyles: exampleInteractionStyles,
  viewport: createViewport({
    width: graph.clientWidth,
    height: graph.clientHeight,
    zoom: 0.6
  })
})
engine.mount(graph)
const outlines = renderer.addLayer(createExampleStateLayer(dark))
const detachInput = attachGraphInput(graph, engine, renderer, {
  policy: { drag: false },
  onClick(pick) {
    if (pick?.type !== 'node' || !engine.store.getNode(pick.nodeId)?.position)
      return
    anchor.value = String(pick.nodeId)
    pin.checked = pins.has(anchor.value)
    syncProfile()
    clearPreview('Anchor changed. Run the comparison again.')
  }
})

const loader = createNeighborLoader({
  store: engine.store,
  maxResponseNodes: 3,
  maxResponseEdges: 3,
  transport: async () => neighborPage
})

let job: GraphLayoutPreviewHandle | undefined
let rows: readonly LabComparison[] = []
let loaded = false
let loading = false
const settings = (): LabSettings => ({
  anchor: anchor.value,
  pins: [...pins],
  region: Number(region.value),
  spacing: Number(spacing.value),
  axes: axes.value as LabSettings['axes']
})

function refresh() {
  const state = job?.getState()
  const reasons = labAvailability({ status: state?.status, loaded, loading })
  for (const action of Object.keys(actions) as LabAction[]) {
    const reason = reasons[action]
    explainAvailability(
      actions[action],
      element(`${action}-help`),
      reason && `${labActionLabels[action]}: ${reason}`
    )
  }
  const snapshot = engine.snapshot()
  const currentAnchor = anchor.value
  const eligible = snapshot.nodes.filter((node) => node.position)
  if (
    eligible.map((node) => node.key).join() !==
    Array.from(anchor.options)
      .map((option) => option.value)
      .join()
  ) {
    anchor.replaceChildren(
      ...eligible.map((node) => new Option(node.label ?? node.key, node.key))
    )
    if (eligible.some((node) => node.key === currentAnchor))
      anchor.value = currentAnchor
  }
  pin.checked = pins.has(anchor.value)
  element('selected-anchor').textContent =
    `Anchor: ${anchor.selectedOptions[0]?.textContent ?? 'None'}`
  graph.dataset.layoutState = JSON.stringify({
    status: state?.status ?? 'idle',
    camera: {
      center: engine.getViewport().center,
      zoom: engine.getViewport().zoom
    },
    positions: snapshot.nodes.map(({ key, position }) => ({ key, position })),
    shown: state?.status === 'preview' ? state.positions : []
  })
}

function clearPreview(message: string) {
  job?.discard()
  job = undefined
  rows = []
  sourceBasis = undefined
  comparison.replaceChildren()
  status.textContent = message
  refresh()
  refreshSource()
}

function updateCards() {
  engine.setStyleRules(labCardStyles([...pins], grow.checked, dark()))
}

profile.replaceChildren(
  ...labProfileIds.map((id) => new Option(labProfiles[id].label, id))
)
function showProfile(id: LabProfileId) {
  const chosen = labProfiles[id]
  profile.value = id
  element('profile-summary').textContent = chosen.summary
  element('profile-requires').textContent = chosen.requires
  element('profile-trade-off').textContent = chosen.tradeOff
  element('profile-unsupported').textContent = chosen.unsupported
  const link = element('profile-link')
  link.hidden = !chosen.link
  const anchorLink = link.querySelector('a')!
  anchorLink.textContent = chosen.link?.text ?? ''
  if (chosen.link) anchorLink.href = chosen.link.href
  else anchorLink.removeAttribute('href')
}
const currentControls = () => ({
  mode: mode.value as LabMode,
  pinAnchor: pins.has(anchor.value),
  region: Number(region.value),
  spacing: Number(spacing.value),
  axes: axes.value as LabSettings['axes']
})
const syncProfile = () =>
  showProfile(matchLabProfile(currentControls(), profile.value as LabProfileId))
showProfile('custom')
profile.addEventListener(
  'change',
  () => {
    const id = profile.value as LabProfileId
    const preset = labProfiles[id].preset
    if (preset) {
      mode.value = preset.mode
      region.value = String(preset.region)
      spacing.value = String(preset.spacing)
      axes.value = preset.axes
      pins.clear()
      if (preset.pinAnchor) pins.add(anchor.value)
      pin.checked = preset.pinAnchor
      updateCards()
    }
    showProfile(id)
    clearPreview(
      preset
        ? `${labProfiles[id].label} settings selected. Compare to see the result.`
        : `${labProfiles[id].label} is not available for this fixture. Settings unchanged.`
    )
  },
  listeners
)

function sourceInput(): LabRecipeInput {
  return {
    graph: snapshotToRawGraph(engine.snapshot()),
    settings: settings(),
    mode: mode.value as LabMode,
    grow: grow.checked,
    dark: dark()
  }
}
let sourceBasis: LabRecipeInput | undefined
const refreshSource = attachLabSource(
  () => sourceBasis ?? sourceInput(),
  lifetime.signal
)

theme.addEventListener(
  'change',
  () => {
    document.documentElement.dataset.theme = theme.value
    clearPreview('Theme changed. Run the comparison again.')
    updateCards()
  },
  listeners
)

const focusAnchor = (focused: boolean) =>
  engine.setInteractionState({
    ...engine.getInteractionState(),
    focusedNodeId: focused ? anchor.value : null
  })
anchor.addEventListener('focus', () => focusAnchor(true), listeners)
anchor.addEventListener('blur', () => focusAnchor(false), listeners)
anchor.addEventListener(
  'change',
  () => focusAnchor(document.activeElement === anchor),
  listeners
)

element('highlight-anchor').addEventListener(
  'click',
  () => {
    const snapshot = engine.snapshot()
    const selected = anchor.value
    const incident = snapshot.edges.filter(
      (edge) => edge.sourceKey === selected || edge.targetKey === selected
    )
    const linked = new Set([
      selected,
      ...incident.flatMap((edge) => [edge.sourceKey, edge.targetKey])
    ])
    engine.setInteractionState({
      ...engine.getInteractionState(),
      highlightedNodeIds: [...linked],
      highlightedEdgeIds: incident.map((edge) => edge.id)
    })
    note.textContent = incident.length
      ? incident
          .map(
            (edge) =>
              `${engine.store.getNode(edge.source)?.label} → ${engine.store.getNode(edge.target)?.label}`
          )
          .join(' · ')
      : 'This anchor has no connections.'
  },
  listeners
)
element('clear-anchor-highlight').addEventListener(
  'click',
  () => {
    engine.setInteractionState({
      ...engine.getInteractionState(),
      highlightedNodeIds: [],
      highlightedEdgeIds: []
    })
    note.textContent = ''
  },
  listeners
)
element('settings').addEventListener(
  'change',
  (event) => {
    if (event.target === pin) {
      if (pin.checked) pins.add(anchor.value)
      else pins.delete(anchor.value)
    }
    if (event.target === pin || event.target === grow) updateCards()
    if (event.target !== grow) syncProfile()
    clearPreview('Settings changed. Run the comparison again.')
  },
  listeners
)
mode.addEventListener(
  'change',
  () => {
    syncProfile()
    clearPreview('Mode changed. Compare again on the same committed positions.')
  },
  listeners
)
async function loadNeighbors() {
  clearPreview('Loading the local neighbor batch…')
  loading = true
  refresh()
  try {
    const result = await loader.load('gateway')
    if (lifetime.signal.aborted) return
    loaded = result.dataCommitted
    status.textContent = loaded
      ? 'Three neighbors are in the source graph. Preview where to place them.'
      : result.error instanceof Error
        ? result.error.message
        : `Neighbor load: ${result.status}.`
  } finally {
    loading = false
    if (!lifetime.signal.aborted) {
      refresh()
      refreshSource()
    }
  }
}

load.addEventListener('click', () => void loadNeighbors(), listeners)

reset.addEventListener(
  'click',
  () => {
    clearPreview('Fixture reset. Camera retained.')
    loaded = false
    pins.clear()
    note.textContent = ''
    engine.setInteractionState({})
    grow.checked = false
    region.value = '0'
    axes.value = 'xy'
    spacing.value = '145'
    mode.value = 'all'
    engine.loadGraph(initialLabGraph())
    anchor.value = 'gateway'
    showProfile('custom')
    updateCards()
    refresh()
    refreshSource()
  },
  listeners
)

function previewArrangement() {
  clearPreview('Comparing all three modes…')
  sourceBasis = sourceInput()
  const selected = sourceBasis.mode
  refreshSource()
  try {
    const next = engine.startLayoutPreview(
      createLabComparison(sourceBasis.settings, selected, (results) => {
        rows = results
        comparison.replaceChildren(
          ...results.map((row) => {
            const item = document.createElement('li')
            item.textContent = `${labModeLabels[row.mode]}: ${row.message}`
            return item
          })
        )
      }),
      labPreviewOptions
    )
    job = next
    const updateStatus = (message: string) => {
      if (job !== next || lifetime.signal.aborted) return
      status.textContent = message
      refresh()
    }
    void next.ready.then(
      () =>
        updateStatus(
          `Previewing ${labModeLabels[selected]}. Committed positions are unchanged.`
        ),
      (error: unknown) =>
        updateStatus(
          error instanceof Error ? error.message : 'Preview unavailable.'
        )
    )
    void next.finished.catch((error: unknown) =>
      updateStatus(error instanceof Error ? error.message : 'Layout ended.')
    )
    refresh()
    return next
  } catch (error) {
    status.textContent =
      error instanceof Error ? error.message : 'Layout could not start.'
  }
}

preview.addEventListener('click', previewArrangement, listeners)

apply.addEventListener(
  'click',
  () => {
    const current = job
    if (!current) return
    void current
      .apply()
      .then((run) => {
        if (job !== current || lifetime.signal.aborted) return
        status.textContent =
          current.getState().status === 'applied'
            ? 'Arrangement applied. Camera retained.'
            : `Layout ended after applying ${run.appliedNodeCount} nodes.`
        refresh()
      })
      .catch(() => {
        /* The finished handler reports the terminal error. */
      })
    refresh()
  },
  listeners
)
discard.addEventListener(
  'click',
  () =>
    clearPreview('Preview discarded. Committed positions and camera retained.'),
  listeners
)
element('fit').addEventListener(
  'click',
  () => {
    const selected = rows.find((row) => row.mode === mode.value)
    let bounds =
      job?.getState().status === 'preview'
        ? selected?.result?.bounds
        : undefined
    if (!bounds) {
      const points = engine
        .snapshot()
        .nodes.flatMap((node) => (node.position ? [node.position] : []))
      if (!points.length) return
      const minX = Math.min(...points.map((point) => point.x))
      const maxX = Math.max(...points.map((point) => point.x))
      const minY = Math.min(...points.map((point) => point.y))
      const maxY = Math.max(...points.map((point) => point.y))
      bounds = {
        minX,
        minY,
        maxX,
        maxY,
        width: maxX - minX,
        height: maxY - minY
      }
    }
    engine.setViewport(fitBounds(engine.getViewport(), bounds, { padding: 65 }))
    refresh()
  },
  listeners
)

const offRender = engine.onLifecycle('render:after', refresh)
refresh()

// A named public fixture, independent of the current browser's local state.
if (
  new URLSearchParams(location.search).get('example') === 'gateway-neighbors'
) {
  mode.value = 'new'
  void loadNeighbors()
    .then(async () => {
      if (!loaded || lifetime.signal.aborted) return
      const comparison = previewArrangement()
      await comparison?.ready
      if (comparison === job && !lifetime.signal.aborted) apply.click()
    })
    .catch((error: unknown) => {
      if (!lifetime.signal.aborted) status.textContent = String(error)
    })
}
window.addEventListener('pagehide', (event) => {
  if (event.persisted) return
  lifetime.abort()
  job?.discard()
  loader.dispose()
  offRender()
  detachInput()
  outlines.dispose()
  engine.destroy()
})
