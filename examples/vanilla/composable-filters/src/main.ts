import {
  createGraphEngine,
  createGroupBackgroundLayer,
  type GraphViewFilter
} from '@graphora/engine'
import {
  createBrowserWorkerForceLayout,
  createCircularLayout,
  createIncrementalLayout
} from '@graphora/layouts'
import {
  CanvasGraphRenderer,
  GRAPHORA_STYLE_ATTRIBUTE,
  createViewport,
  worldToScreen
} from '@graphora/renderer'

import './style.css'

interface ServiceData {
  readonly active: boolean
  readonly area: 'frontend' | 'backend'
}

interface DependencyData {
  readonly production: boolean
}

function requiredElement<T extends HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector)
  if (element === null) throw new Error(`Missing example element: ${selector}`)
  return element
}
const container = requiredElement<HTMLDivElement>('#graph')
const status = requiredElement<HTMLOutputElement>('#status')
const activeButton = requiredElement<HTMLButtonElement>('#active')
const frontendButton = requiredElement<HTMLButtonElement>('#frontend')

const activeFilters: readonly GraphViewFilter<ServiceData, DependencyData>[] = [
  {
    id: 'active-services',
    kind: 'node-filter',
    predicate: (node) => node.data?.active === true
  },
  {
    id: 'production-dependencies',
    kind: 'edge-filter',
    predicate: (edge) => edge.data?.production === true
  }
]

const frontendFilters: readonly GraphViewFilter<ServiceData, DependencyData>[] =
  [
    ...activeFilters,
    {
      id: 'frontend-services',
      kind: 'node-filter',
      predicate: (node) => node.data?.area === 'frontend'
    }
  ]

void main()

async function main(): Promise<void> {
  const renderer = new CanvasGraphRenderer<ServiceData, DependencyData>()
  const workerLayout = createBrowserWorkerForceLayout<
    ServiceData,
    DependencyData
  >({
    iterations: 80,
    seed: 24,
    linkDistance: 110,
    chargeStrength: -180,
    timeoutMs: 30_000
  })
  const engine = createGraphEngine<ServiceData, DependencyData>({
    graph: {
      nodes: [
        {
          id: 'web',
          label: 'Web',
          data: { active: true, area: 'frontend' },
          attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { fill: '#0ea5e9' } }
        },
        {
          id: 'docs',
          label: 'Docs',
          data: { active: true, area: 'frontend' },
          attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { fill: '#8b5cf6' } }
        },
        {
          id: 'api',
          label: 'API',
          data: { active: true, area: 'backend' },
          attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { fill: '#22c55e' } }
        },
        {
          id: 'legacy',
          label: 'Legacy',
          data: { active: false, area: 'backend' },
          attributes: { [GRAPHORA_STYLE_ATTRIBUTE]: { fill: '#94a3b8' } }
        }
      ],
      edges: [
        {
          id: 'web-api',
          source: 'web',
          target: 'api',
          data: { production: true }
        },
        {
          id: 'docs-web',
          source: 'docs',
          target: 'web',
          data: { production: true }
        },
        {
          id: 'docs-api-preview',
          source: 'docs',
          target: 'api',
          data: { production: false }
        },
        {
          id: 'api-legacy',
          source: 'api',
          target: 'legacy',
          data: { production: true }
        }
      ]
    },
    renderer,
    layout: {
      name: 'worker-or-incremental',
      capabilities: { nodeGeometry: 'optional' },
      run: (snapshot, context) =>
        useIncremental
          ? incrementalLayout.run(snapshot, context)
          : workerLayout.run(snapshot, context)
    },
    viewFilters: activeFilters,
    viewport: createViewport({
      width: container.clientWidth,
      height: container.clientHeight
    }),
    theme: {
      backgroundColor: '#f8fafc',
      node: { radius: 24 },
      edge: { stroke: '#64748b', strokeWidth: 2 },
      label: { fontSize: 13 }
    }
  })

  const incrementalLayout = createIncrementalLayout<
    ServiceData,
    DependencyData
  >()
  let useIncremental = false
  engine.mount(container)
  const groups = [
    { id: 'organization', label: 'Organization' },
    { id: 'platform', label: 'Platform', parentId: 'organization' },
    {
      id: 'frontend',
      label: 'Frontend',
      parentId: 'platform',
      nodeIds: ['web', 'docs']
    }
  ]
  engine.setViewGroups({ groups })
  renderer.addLayer(
    createGroupBackgroundLayer({ snapshot: () => engine.viewSnapshot() })
  )
  const groupControls = document.createElement('div')
  for (const [title, collapsedGroupIds] of [
    ['Collapse frontend', ['frontend']],
    ['Collapse organization', ['organization']],
    ['Expand groups', []]
  ] as const) {
    const button = document.createElement('button')
    button.textContent = title
    button.addEventListener('click', () => {
      const result = engine.setViewGroups({ groups, collapsedGroupIds })
      if (!result.ok) {
        status.value = String(result.error)
        return
      }
      engine.render()
      updateEvidence(title)
    })
    groupControls.append(button)
  }
  container.before(groupControls)
  const arrange = document.createElement('button')
  arrange.textContent = 'Arrange frontend locally (pin Web)'
  arrange.addEventListener('click', () => {
    if (!engine.viewSnapshot().nodes.some((node) => node.key === 'docs')) {
      status.value = 'Expand groups before arranging frontend locally.'
      return
    }
    useIncremental = true
    incrementalLayout.setOptions({
      movableNodeKeys: ['web', 'docs'],
      controlledNodeKeys: ['web'],
      iterations: 48
    })
    engine.setLayoutGeometry(engine.createLayoutGeometry({ padding: 4 }))
    void engine
      .runLayout()
      .then(() => {
        engine.render()
        container.dataset.localLayout = 'complete'
        updateEvidence(
          'Frontend locally arranged; Web and other services pinned'
        )
      })
      .catch((error) => {
        status.value = String(error)
      })
  })
  groupControls.append(arrange)
  const animate = document.createElement('button')
  animate.textContent = 'Animate visible layout'
  animate.addEventListener('click', () => {
    const target = createCircularLayout({ radius: 160 }).run(
      engine.viewSnapshot()
    )
    const handle = engine.animateLayoutResult(target, {
      durationMs: 1000,
      fitToView: { padding: 72 }
    })
    void handle.finished
      .then((result) => {
        if (result.status === 'completed') {
          container.dataset.layoutAnimation = 'complete'
          updateEvidence('Animated visible layout')
        }
      })
      .catch((error) => {
        status.value = String(error)
      })
  })
  groupControls.append(animate)
  const focus = document.createElement('button')
  focus.textContent = 'Animate camera focus'
  focus.addEventListener('click', () => {
    const nodes = engine.viewSnapshot().nodes
    const node = nodes.find((node) => node.key === 'web') ?? nodes[0]
    if (node?.position === null || node === undefined) return
    const handle = engine.animateViewport(
      { center: node.position, zoom: 1.8 },
      { durationMs: 300 }
    )
    void handle.finished
      .then((result) => {
        if (result.status === 'completed')
          container.dataset.cameraAnimation = 'complete'
      })
      .catch((error) => {
        status.value = String(error)
      })
  })
  groupControls.append(focus)
  await engine.runLayout({ fitToView: { padding: 72 } })
  engine.render()
  updateEvidence('All active')
  container.dataset.workerLayout = 'complete'

  activeButton.addEventListener('click', () => {
    applyFilters(activeFilters, 'All active')
  })
  frontendButton.addEventListener('click', () => {
    applyFilters(frontendFilters, 'Frontend only')
  })
  container.addEventListener('click', (event) => {
    const bounds = container.getBoundingClientRect()
    const picked = engine.pick({
      x: event.clientX - bounds.left,
      y: event.clientY - bounds.top
    })
    if (picked?.type !== 'node') {
      return
    }
    const sourceIds = picked.provenance.sourceNodeKeys.join(', ')
    engine.setInteractionState({ selectedNodeIds: [picked.nodeId] })
    engine.render()
    status.value = `Picked ${String(picked.nodeId)} from source ${sourceIds}`
    container.dataset.pickedNode = String(picked.nodeId)
    container.dataset.pickedSourceKeys = sourceIds
  })

  window.addEventListener(
    'pagehide',
    () => {
      workerLayout.dispose()
      incrementalLayout.dispose()
      engine.destroy()
    },
    { once: true }
  )

  function applyFilters(
    filters: readonly GraphViewFilter<ServiceData, DependencyData>[],
    label: string
  ): void {
    const result = engine.setViewFilters(filters)
    if (!result.ok) {
      status.value = `Filter failed: ${String(result.error)}`
      return
    }
    engine.render()
    activeButton.setAttribute('aria-pressed', String(filters === activeFilters))
    frontendButton.setAttribute(
      'aria-pressed',
      String(filters === frontendFilters)
    )
    updateEvidence(label)
  }

  function updateEvidence(label: string): void {
    const source = engine.snapshot()
    const view = engine.viewSnapshot()
    container.dataset.sourceCount = String(source.nodes.length)
    container.dataset.visibleCount = String(view.nodes.length)
    container.dataset.visibleNodeIds = view.nodes
      .map((node) => String(node.id))
      .join(',')
    container.dataset.sourceVersion = String(source.version)
    container.dataset.viewVersion = String(view.view?.version ?? 0)
    container.dataset.nodePositions = JSON.stringify(
      view.nodes.map((node) => ({ id: node.id, position: node.position }))
    )
    const group = view.nodes.find((node) =>
      view.provenance.nodes.some(
        (p) => p.kind === 'group' && p.visibleKey === node.key
      )
    )
    if (group?.position) {
      const point = worldToScreen(engine.getViewport(), group.position)
      container.dataset.groupX = String(point.x)
      container.dataset.groupY = String(point.y)
    }
    const web = view.nodes.find((node) => node.id === 'web')
    if (web?.position !== null && web?.position !== undefined) {
      const point = worldToScreen(engine.getViewport(), web.position)
      container.dataset.webX = point.x.toFixed(2)
      container.dataset.webY = point.y.toFixed(2)
    }
    status.value = `${label}: ${view.nodes.length} visible of ${source.nodes.length} source nodes`
  }
}
