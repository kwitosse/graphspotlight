import {
  createExampleStateLayer,
  exampleInteractionStyles
} from '../../../shared/graph-state-recipe.js'
import { DemoShellRenderer } from '../../../shared/demo-shell.js'
import { swapPaint } from '../../../shared/paint-swap.js'
import {
  applyColorMode,
  colorMode,
  watchColorMode
} from '../../../shared/product-appearance.js'
import { createGraphEngine } from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { createViewport, fitBounds } from '@graphspotlight/renderer'
import { scenes, visualFixture, type Scene } from './fixtures.js'
import {
  createVisualRecipe,
  kinds,
  profiles,
  type Profile,
  type Service
} from './recipes.js'
import './style.css'

const element = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T
const surface = element('graph')
const recipe = element<HTMLSelectElement>('recipe')
const theme = element<HTMLSelectElement>('theme')
const categoryFilter = element<HTMLSelectElement>('category-filter')
const reverse = element<HTMLInputElement>('reverse')
const connections = element('connections')
const categoryLegend = element('category-legend')
const sizeLegend = element('size-legend')
const root = document.documentElement
// Start with the site appearance; the local Theme control previews either mode.
theme.value = colorMode(root)
const dark = () => theme.value === 'dark'
categoryFilter.append(
  ...kinds.map((kind) => new Option(kind, kind)),
  new Option('Missing / unknown', 'fallback')
)
const scene = element<HTMLSelectElement>('scene')
const override = element<HTMLInputElement>('override')
const readService = element<HTMLSelectElement>('read-service')
const selection = element('selection')
const serviceData = element('service-data')
const encoding = element('encoding')
const recipeUrl = element<HTMLInputElement>('recipe-url')
const recipeStatus = element<HTMLOutputElement>('recipe-url-status')
const pngStatus = element<HTMLOutputElement>('png-status')
const recipeSelects = [recipe, scene, theme, categoryFilter]
const recipeSwitches = [override, reverse]
const initialOptions = new URLSearchParams(location.search)
for (const select of recipeSelects) {
  const value = initialOptions.get(select.id)
  if (
    value !== null &&
    Array.from(select.options).some((option) => option.value === value)
  )
    select.value = value
}
for (const input of recipeSwitches)
  input.checked = initialOptions.get(input.id) === '1'
applyColorMode(root, dark() ? 'dark' : 'light')

function updateRecipeUrl() {
  const url = new URL(location.pathname, location.href)
  for (const select of recipeSelects)
    if (select.value) url.searchParams.set(select.id, select.value)
  for (const input of recipeSwitches)
    if (input.checked) url.searchParams.set(input.id, '1')
  if (url.href !== recipeUrl.value) recipeStatus.value = ''
  recipeUrl.value = url.href
}

const lifetime = new AbortController()
const listener = { signal: lifetime.signal }
const mutedLabel = '#57594f'
const darkMutedLabel = new Map([[mutedLabel, '#a7ab9f']])
const renderer = new DemoShellRenderer<Service>(
  {
    labels: { mode: 'automatic', minZoom: 0, collisionPadding: 2, nodeGap: 8 }
  },
  (snapshot) =>
    snapshot.interaction.highlightedNodeIds.length
      ? swapPaint(snapshot, darkMutedLabel)
      : snapshot
)
const engine = createGraphEngine<Service>({
  graph: visualFixture('small'),
  renderer,
  theme: { backgroundColor: 'transparent' },
  interactionStyles: {
    ...exampleInteractionStyles,
    dimmed: { ...exampleInteractionStyles.dimmed, label: { fill: mutedLabel } }
  },
  viewport: createViewport({
    width: surface.clientWidth,
    height: surface.clientHeight,
    maxZoom: 1.3
  })
})
engine.mount(surface)
const outlines = renderer.addLayer(createExampleStateLayer<Service>(dark))

function describe(key: string) {
  const node = engine.store.getNode(key)
  if (!node) return 'Select a service to read its full label and values.'
  const kind = node.data?.kind
  const category =
    kind === undefined
      ? 'Missing kind'
      : kinds.some((value) => value === kind)
        ? kind
        : `Unknown kind (${kind})`
  const requests = node.data?.requests
  return `${node.label} · ${category} · ${requests === undefined ? 'Missing request rate' : `${requests} requests/s`}`
}

const detach = attachGraphInput(surface, engine, renderer, {
  cursorFeedback: matchMedia('(hover: hover) and (pointer: fine)').matches,
  policy: { drag: false },
  onClick(pick) {
    selection.textContent = describe(
      pick?.type === 'node' ? String(pick.nodeId) : ''
    )
  }
})
function updateRecipe() {
  const profile = recipe.value as Profile
  const currentScene = scene.value as Scene
  const columns = scenes[currentScene].columns
  const labelWidth = Math.floor((surface.clientWidth - 94) / (columns - 1)) - 10
  const { rules, category, size } = createVisualRecipe(
    profile,
    {
      ...(override.checked ? { edge: { strokeWidth: 3 } } : {}),
      ...(currentScene === 'dense' && profile === 'cards'
        ? { node: { radius: 19 } }
        : {}),
      ...(currentScene === 'dense'
        ? { label: { maxWidth: 82, maxLines: 1, fontSize: 12 } }
        : {
            label: {
              maxWidth: Math.max(
                26,
                Math.min(labelWidth, profiles[profile].label.maxWidth)
              )
            }
          })
    },
    dark()
  )
  engine.setStyleRules(rules)
  categoryLegend.replaceChildren(
    ...category.legend.map((entry) => {
      const item = document.createElement('li')
      const swatch = document.createElement('span')
      swatch.className = 'legend-swatch'
      swatch.style.backgroundColor = entry.output
      swatch.setAttribute('aria-hidden', 'true')
      item.append(
        swatch,
        entry.kind === 'missing'
          ? 'Missing kind (no value) or unknown kind (outside these four categories)'
          : entry.input!
      )
      return item
    })
  )
  sizeLegend.replaceChildren(
    ...(size?.legend ?? []).map((entry) => {
      const item = document.createElement('li')
      item.textContent =
        entry.kind === 'missing'
          ? `Missing rate · ${entry.output} world-unit radius`
          : `${entry.input} requests/s · ${entry.output} world-unit radius`
      return item
    })
  )
  encoding.textContent = profiles[profile].description
  if (scene.value === 'dense') {
    encoding.textContent +=
      ' The overview shows a subset of labels. Open Service data to read any label.'
    if (profile === 'cards')
      encoding.textContent += ' Cards use a smaller body in the dense scene.'
  }
  updateRecipeUrl()
}

function fit() {
  const points = engine.snapshot().nodes.map((node) => node.position!)
  const minX = Math.min(...points.map((point) => point.x))
  const minY = Math.min(...points.map((point) => point.y))
  const maxX = Math.max(...points.map((point) => point.x))
  const maxY = Math.max(...points.map((point) => point.y))
  engine.setViewport(
    fitBounds(
      engine.getViewport(),
      {
        minX,
        minY,
        maxX,
        maxY,
        width: maxX - minX,
        height: maxY - minY
      },
      { padding: 47 }
    )
  )
}

function updateVisibleServices() {
  const prior = readService.value
  readService.replaceChildren(
    ...engine
      .viewSnapshot()
      .nodes.map((node) => new Option(node.label, node.key))
  )
  if (Array.from(readService.options).some((option) => option.value === prior))
    readService.value = prior
  serviceData.textContent = describe(readService.value)
}

function filterServices() {
  const category = categoryFilter.value
  engine.setViewFilters(
    category === ''
      ? []
      : [
          {
            id: 'service-kind',
            kind: 'node-filter',
            predicate: (node) =>
              category === 'fallback'
                ? !kinds.some((kind) => kind === node.data?.kind)
                : node.data?.kind === category
          }
        ]
  )
  const interaction = engine.getInteractionState()
  engine.setInteractionState({
    ...interaction,
    highlightedNodeIds: [],
    highlightedEdgeIds: []
  })
  connections.textContent = ''
  selection.textContent = describe(String(interaction.selectedNodeIds[0] ?? ''))
  updateVisibleServices()
  updateRecipeUrl()
}

function updateScene() {
  const graph = visualFixture(scene.value as Scene)
  engine.loadGraph(
    reverse.checked
      ? {
          nodes: [...graph.nodes].reverse(),
          edges: [...(graph.edges ?? [])].reverse()
        }
      : graph
  )
  connections.textContent = ''
  selection.textContent = describe('')
  filterServices()
  fit()
}

theme.addEventListener(
  'change',
  () => {
    applyColorMode(root, dark() ? 'dark' : 'light')
    updateRecipe()
  },
  listener
)
const stopWatching = watchColorMode(root, (mode) => {
  if (theme.value === mode) return
  theme.value = mode
  updateRecipe()
})
lifetime.signal.addEventListener('abort', stopWatching)
categoryFilter.addEventListener('change', filterServices, listener)
reverse.addEventListener('change', updateScene, listener)
element('select-service').addEventListener(
  'click',
  () => {
    engine.setInteractionState({
      ...engine.getInteractionState(),
      selectedNodeIds: readService.value ? [readService.value] : []
    })
    selection.textContent = describe(readService.value)
  },
  listener
)
element('highlight-service').addEventListener(
  'click',
  () => {
    const key = readService.value
    if (!key) return
    const edges = engine
      .viewSnapshot()
      .edges.filter((edge) => edge.sourceKey === key || edge.targetKey === key)
    const nodes = new Set([
      key,
      ...edges.flatMap((edge) => [edge.sourceKey, edge.targetKey])
    ])
    engine.setInteractionState({
      ...engine.getInteractionState(),
      highlightedNodeIds: [...nodes],
      highlightedEdgeIds: edges.map((edge) => edge.id)
    })
    connections.textContent = edges.length
      ? edges
          .map(
            (edge) =>
              `${engine.store.getNode(edge.source)?.label} → ${engine.store.getNode(edge.target)?.label}`
          )
          .join(' · ')
      : 'This service has no connections in the current view.'
  },
  listener
)
element('clear-highlight').addEventListener(
  'click',
  () => {
    engine.setInteractionState({
      ...engine.getInteractionState(),
      highlightedNodeIds: [],
      highlightedEdgeIds: []
    })
    connections.textContent = ''
  },
  listener
)
const updateFocus = (focused: boolean) => {
  engine.setInteractionState({
    ...engine.getInteractionState(),
    focusedNodeId: focused && readService.value ? readService.value : null
  })
}
readService.addEventListener('focus', () => updateFocus(true), listener)
readService.addEventListener('blur', () => updateFocus(false), listener)

recipe.addEventListener('change', updateRecipe, listener)
scene.addEventListener(
  'change',
  () => {
    updateRecipe()
    updateScene()
  },
  listener
)
override.addEventListener('change', updateRecipe, listener)
readService.addEventListener(
  'change',
  () => {
    serviceData.textContent = describe(readService.value)
    updateFocus(document.activeElement === readService)
  },
  listener
)
function zoomBy(factor: number) {
  engine.setViewport({ zoom: engine.getViewport().zoom * factor })
}

element('zoom-out').addEventListener('click', () => zoomBy(0.8), listener)
element('zoom-in').addEventListener('click', () => zoomBy(1.25), listener)
element('fit').addEventListener('click', fit, listener)
element('copy-recipe-url').addEventListener(
  'click',
  async () => {
    try {
      await navigator.clipboard.writeText(recipeUrl.value)
      recipeStatus.value = 'Recipe link copied.'
    } catch {
      recipeUrl.focus()
      recipeUrl.select()
      recipeStatus.value = 'Copy the selected recipe URL.'
    }
  },
  listener
)
element('download-png').addEventListener(
  'click',
  () => {
    try {
      const image = renderer.exportImage({ type: 'image/png' })
      const link = document.createElement('a')
      link.href = image.dataUrl
      link.download = 'service-graph.png'
      link.click()
      pngStatus.value = ''
    } catch {
      pngStatus.value = 'Could not export the graph as PNG.'
    }
  },
  listener
)
element('reset').addEventListener(
  'click',
  () => {
    recipe.value = 'network'
    override.checked = false
    categoryFilter.value = ''
    filterServices()
    updateRecipe()
  },
  listener
)
const resize = new ResizeObserver(updateRecipe)
resize.observe(surface)
updateRecipe()
updateScene()
window.addEventListener('pagehide', (event) => {
  if (event.persisted) return
  resize.disconnect()
  lifetime.abort()
  detach()
  outlines.dispose()
  engine.destroy()
})
