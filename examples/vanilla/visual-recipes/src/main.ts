import { createGraphEngine } from '@graphora/engine'
import { attachGraphInput } from '@graphora/interactions'
import {
  CanvasGraphRenderer,
  createViewport,
  fitBounds
} from '@graphora/renderer'
import { scenes, visualFixture, type Scene } from './fixtures.js'
import {
  createVisualRecipe,
  profiles,
  type Profile,
  type Service
} from './recipes.js'
import './style.css'

const element = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T
const surface = element('graph')
const recipe = element<HTMLSelectElement>('recipe')
const scene = element<HTMLSelectElement>('scene')
const override = element<HTMLInputElement>('override')
const readService = element<HTMLSelectElement>('read-service')
const selection = element('selection')
const serviceData = element('service-data')
const encoding = element('encoding')
const lifetime = new AbortController()
const listener = { signal: lifetime.signal }
const renderer = new CanvasGraphRenderer<Service>()
const engine = createGraphEngine<Service>({
  graph: visualFixture('small'),
  renderer,
  theme: { backgroundColor: '#f4f4f1' },
  viewport: createViewport({
    width: surface.clientWidth,
    height: surface.clientHeight,
    maxZoom: 1.3
  })
})
engine.mount(surface)

function describe(key: string) {
  const node = engine.store.getNode(key)
  if (!node) return 'Select a service to read its full label and values.'
  const category = node.data?.kind ?? 'Missing kind'
  const requests = node.data?.requests
  return `${node.label} · ${category} · ${requests === undefined ? 'Missing request rate' : `${requests} requests/s`}`
}

const detach = attachGraphInput(surface, engine, renderer, {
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
  const { rules } = createVisualRecipe(profile, {
    ...(override.checked ? { edge: { strokeWidth: 3 } } : {}),
    ...(currentScene === 'dense' && profile === 'cards'
      ? { node: { radius: 19 } }
      : {}),
    ...(labelWidth < profiles[profile].label.maxWidth
      ? {
          label: {
            maxWidth: Math.max(
              26,
              currentScene === 'dense' ? labelWidth * 3 : labelWidth
            )
          }
        }
      : {})
  })
  engine.setStyleRules(rules)
  encoding.textContent = profiles[profile].description
  if (scene.value === 'dense') {
    encoding.textContent +=
      ' The overview shows a subset of labels. Open Service data to read any label.'
    if (profile === 'cards')
      encoding.textContent += ' Cards use a smaller body in the dense scene.'
  }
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

function updateScene() {
  const graph = visualFixture(scene.value as Scene)
  engine.loadGraph(graph)
  readService.replaceChildren(
    ...graph.nodes.map((node) => new Option(node.label, String(node.id)))
  )
  serviceData.textContent = describe(readService.value)
  selection.textContent = describe('')
  fit()
}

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
  },
  listener
)
element('fit').addEventListener('click', fit, listener)
element('reset').addEventListener(
  'click',
  () => {
    recipe.value = 'network'
    override.checked = false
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
  engine.destroy()
})
