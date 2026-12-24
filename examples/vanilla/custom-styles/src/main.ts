import {
  createGraphEngine,
  type GraphStyleRules,
  type AdditionalLabel
} from '@graphspotlight/engine'
import { attachGraphInput } from '@graphspotlight/interactions'
import { createCircularLayout } from '@graphspotlight/layouts'
import {
  CanvasGraphRenderer,
  GRAPHORA_STYLE_ATTRIBUTE,
  GRAPHORA_LIGHT_THEME,
  GRAPHORA_DARK_THEME,
  type ResolvedTheme,
  createViewport,
  fitBounds,
  createCategoricalStyleScale,
  createRadiusStyleScale
} from '@graphspotlight/renderer'

import { DemoShellRenderer } from '../../../shared/demo-shell.js'
import './style.css'

const containers = ['#graph', '#dark-graph'].map((selector) => {
  const element = document.querySelector<HTMLDivElement>(selector)
  if (element === null) throw new Error('Missing graph container.')
  return element
})
const engines: ReturnType<typeof createGraphEngine>[] = []

void Promise.all([
  main(containers[0]!, GRAPHORA_LIGHT_THEME, false),
  main(containers[1]!, GRAPHORA_DARK_THEME, true)
]).then(() => {
  const button = document.querySelector<HTMLButtonElement>('#highlight')!
  button.disabled = false
  button.addEventListener('click', () => {
    const active = button.getAttribute('aria-pressed') !== 'true'
    button.setAttribute('aria-pressed', String(active))
    for (const engine of engines) {
      engine.setInteractionState({
        highlightedNodeIds: active ? ['ingest', 'model'] : [],
        highlightedEdgeIds: active ? ['ingest-model'] : []
      })
    }
  })
})

async function main(
  container: HTMLDivElement,
  preset: ResolvedTheme,
  dark: boolean
): Promise<void> {
  // The two preset comparisons keep their named light and dark palettes.
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    graph: {
      nodes: [
        {
          id: 'ingest',
          label: 'Ingest',
          attributes: {
            [GRAPHORA_STYLE_ATTRIBUTE]: {
              fill: '#14b8a6',
              radius: 26,
              label: { fontWeight: '700' }
            }
          }
        },
        {
          id: 'model',
          label: 'Model',
          attributes: {
            [GRAPHORA_STYLE_ATTRIBUTE]: {
              fill: '#8b5cf6',
              radius: 30
            }
          }
        },
        {
          id: 'report',
          label: 'Preset default'
          // No item override: this node demonstrates the preset fill.
        }
      ],
      edges: [
        {
          id: 'ingest-model',
          source: 'ingest',
          target: 'model',
          label: 'features',
          attributes: {
            [GRAPHORA_STYLE_ATTRIBUTE]: {
              stroke: '#14b8a6',
              strokeWidth: 3,
              curved: true
            }
          }
        },
        {
          id: 'model-report',
          source: 'model',
          target: 'report',
          label: 'scores',
          attributes: {
            [GRAPHORA_STYLE_ATTRIBUTE]: {
              stroke: '#8b5cf6',
              strokeWidth: 3
            }
          }
        }
      ]
    },
    renderer,
    layout: createCircularLayout({ radius: 130, startAngle: -Math.PI / 2 }),
    viewport: createViewport({
      width: container.clientWidth,
      height: container.clientHeight
    }),
    theme: {
      ...preset,
      node: { ...preset.node, radius: 22 },
      edge: { ...preset.edge, arrow: { ...preset.edge.arrow, size: 10 } },
      label: { ...preset.label, fontSize: 13 },
      edgeLabel: { ...preset.edgeLabel, fontSize: 12 }
    },
    // Presets configure base tokens, while overlays keep their own precedence.
    // Bright highlight labels remain readable against the dark background.
    interactionStyles: dark
      ? {
          highlight: {
            node: { stroke: '#5eead4' },
            edge: { stroke: '#5eead4' },
            label: { fill: '#99f6e4' }
          },
          dimmed: { label: { fill: '#94a3b8' } }
        }
      : undefined
  })

  engines.push(engine)
  engine.mount(container)
  await engine.runLayout({ fitToView: { padding: 100 } })
  window.addEventListener('pagehide', () => engine.destroy(), { once: true })
  container.dataset.ready = 'true'
}

// This example keeps its complete runnable source in the catalog entrypoint.
function mountRuleExample(): void {
  interface Service {
    kind: 'api' | 'worker' | 'storage'
    load: number
  }
  const container = document.querySelector<HTMLDivElement>('#rule-graph')!
  const palette = document.querySelector<HTMLSelectElement>('#rule-palette')!
  const scale = document.querySelector<HTMLInputElement>('#rule-size')!
  const status = document.querySelector<HTMLOutputElement>('#rule-status')!
  function rules(): GraphStyleRules<Service> {
    const colors =
      palette.value === 'alternate'
        ? { api: '#dc2626', worker: '#7c3aed', storage: '#0891b2' }
        : { api: '#2563eb', worker: '#d97706', storage: '#059669' }
    const sized = scale.checked
    const colorScale = createCategoricalStyleScale({
      categories: ['api', 'worker', 'storage'],
      colors: [colors.api, colors.worker, colors.storage],
      missing: '#64748b'
    })
    const radiusScale = createRadiusStyleScale({
      domain: [0, 4],
      range: [0, 48],
      encoding: 'radius',
      missing: 16
    })
    const legend = document.querySelector<HTMLUListElement>('#rule-legend')!
    legend.replaceChildren(
      ...colorScale.legend.map((entry) => {
        const item = document.createElement('li')
        const swatch = document.createElement('span')
        swatch.textContent = '■ '
        swatch.style.color = entry.output
        item.append(
          swatch,
          entry.kind === 'missing' ? 'Unknown type' : entry.input!
        )
        item.dataset.color = entry.output
        return item
      })
    )
    if (sized) {
      for (const entry of radiusScale.legend) {
        const item = document.createElement('li')
        item.textContent = `${entry.kind === 'missing' ? 'Missing load' : `Load ${entry.input}`}: radius ${entry.output}px`
        legend.append(item)
      }
    }
    return {
      nodes: [
        {
          id: 'service-appearance',
          appearance: (node) => ({
            node: {
              fill: colorScale.map(node.data?.kind),
              radius: sized ? radiusScale.map(node.data?.load) : 16
            },
            label: { fontWeight: node.data!.load >= 3 ? '700' : '400' }
          })
        }
      ],
      edges: [
        {
          id: 'connections',
          appearance: { edge: { stroke: '#64748b', strokeWidth: 2 } }
        }
      ]
    }
  }
  const engine = createGraphEngine<Service>({
    graph: {
      nodes: [
        {
          id: 'api',
          label: 'API',
          data: { kind: 'api', load: 2 },
          position: { x: -140, y: 0 }
        },
        {
          id: 'worker',
          label: 'Worker',
          data: { kind: 'worker', load: 1 },
          position: { x: 0, y: 0 }
        },
        {
          id: 'db',
          label: 'Database',
          data: { kind: 'storage', load: 3 },
          position: { x: 140, y: 0 }
        }
      ],
      edges: [
        { id: 'dispatch', source: 'api', target: 'worker' },
        { id: 'persist', source: 'worker', target: 'db' }
      ]
    },
    renderer: new DemoShellRenderer(),
    styleRules: rules(),
    viewport: createViewport({
      width: container.clientWidth,
      height: container.clientHeight,
      maxZoom: 1.2
    }),
    theme: { backgroundColor: '#f8fafc' }
  })
  engine.mount(container)
  function describe(): void {
    const selected = engine.getInteractionState().selectedNodeIds[0]
    status.value =
      selected === undefined
        ? 'Click a service to select it.'
        : `Selected ${engine.store.getNode(selected)?.label}. API load: ${engine.store.getNode('api')!.data!.load}.`
    container.dataset.version = String(engine.store.getVersion())
    container.dataset.sourceStyles = String(
      engine.store
        .getNodes()
        .some((node) => Object.hasOwn(node.attributes, 'graphora:style'))
    )
  }
  function updateRules(): void {
    engine.setStyleRules(rules())
    describe()
  }
  palette.addEventListener('change', updateRules)
  scale.addEventListener('change', updateRules)
  document.querySelector('#rule-load')!.addEventListener('click', () => {
    const node = engine.store.getNode('api')!
    engine.store.updateNodeData('api', {
      ...node.data!,
      load: node.data!.load === 2 ? 4 : 2
    })
    describe()
  })
  container.addEventListener('click', (event) => {
    const rect = container.getBoundingClientRect()
    const hit = engine.pick({
      x: event.clientX - rect.left,
      y: event.clientY - rect.top
    })
    engine.setInteractionState({
      selectedNodeIds: hit?.type === 'node' ? [hit.nodeId] : []
    })
    describe()
  })
  const observer = new ResizeObserver(() => {
    engine.resize({
      width: container.clientWidth,
      height: container.clientHeight
    })
    engine.setViewport(
      fitBounds(engine.getViewport(), engine.store.getBounds(), { padding: 80 })
    )
  })
  observer.observe(container)
  describe()
  window.addEventListener(
    'pagehide',
    () => {
      observer.disconnect()
      engine.destroy()
    },
    { once: true }
  )
}

mountRuleExample()

async function mountMultilineExample(): Promise<void> {
  await document.fonts.ready
  const container = document.querySelector<HTMLDivElement>('#multiline-graph')!
  const button = document.querySelector<HTMLButtonElement>('#label-width')!
  const list = document.querySelector<HTMLUListElement>('#full-labels')!
  const reconciliationId =
    'paymentRe\u0301conciliationProdEuCentralLedgerBatch20261123T142357Z78ce6c5d16914edbb487f0f78fc6481d'
  const nodes = [
    {
      id: 'latin',
      label: `Investigation\r\nA deliberately long plain-text title with more details\n${reconciliationId}`,
      position: { x: -190, y: 0 }
    },
    {
      id: 'cjk',
      label: '日本語の折り返し\n空白のない文章でも読みやすく表示できます',
      position: { x: 0, y: 0 }
    },
    {
      id: 'rtl',
      label: 'مرحبا بالعالم\nتفاصيل التحقيق 123 مع نص طويل إضافي',
      position: { x: 190, y: 0 },
      attributes: {
        [GRAPHORA_STYLE_ATTRIBUTE]: { label: { direction: 'rtl' } }
      }
    }
  ]
  for (const node of nodes) {
    const item = document.createElement('li')
    item.textContent = node.label
    list.append(item)
  }
  const renderer = new DemoShellRenderer()
  const engine = createGraphEngine({
    graph: { nodes },
    renderer,
    viewport: createViewport({
      width: container.clientWidth,
      height: container.clientHeight
    }),
    theme: {
      label: {
        fontFamily: 'Arial, sans-serif',
        fontSize: 18,
        maxWidth: 180,
        maxLines: 3,
        lineHeight: 24,
        backgroundFill: '#e0f2fe',
        backgroundPadding: 4
      }
    }
  })
  engine.mount(container)
  const resize = () => {
    engine.resize({
      width: container.clientWidth,
      height: container.clientHeight
    })
    engine.setViewport(
      fitBounds(engine.getViewport(), engine.store.getBounds(), {
        padding: 100
      })
    )
  }
  resize()
  const observer = new ResizeObserver(resize)
  observer.observe(container)
  button.addEventListener('click', () => {
    const narrow = button.getAttribute('aria-pressed') !== 'true'
    engine.setStyleRules({
      nodes: [
        {
          id: 'label-width',
          appearance: { label: { maxWidth: narrow ? 100 : 180 } }
        }
      ]
    })
    button.setAttribute('aria-pressed', String(narrow))
  })
  const fontsChanged = () => renderer.invalidateLabels()
  document.fonts.addEventListener('loadingdone', fontsChanged)
  container.dataset.ready = 'true'
  window.addEventListener(
    'pagehide',
    () => {
      observer.disconnect()
      document.fonts.removeEventListener('loadingdone', fontsChanged)
      engine.destroy()
    },
    { once: true }
  )
}
void mountMultilineExample()

async function mountAdditionalLabels(): Promise<void> {
  await document.fonts.ready
  const container = document.querySelector<HTMLDivElement>(
    '#additional-label-graph'
  )!
  const status = document.querySelector<HTMLOutputElement>(
    '#additional-label-status'
  )!
  const list = document.querySelector<HTMLUListElement>(
    '#additional-label-list'
  )!
  const additionalLabels: readonly AdditionalLabel[] = [
    {
      id: 'weight',
      ownerType: 'edge',
      ownerId: 'trade',
      text: 'Weight: 42',
      screenOffset: { x: 0, y: -48 },
      style: { backgroundFill: '#fef3c7' }
    },
    {
      id: 'role',
      ownerType: 'edge',
      ownerId: 'trade',
      text: 'Role: supplier\nFull relationship details',
      screenOffset: { x: 0, y: 48 },
      style: { backgroundFill: '#e0f2fe' }
    }
  ]
  const renderer = new DemoShellRenderer({ labels: { pickable: true } })
  const engine = createGraphEngine({
    additionalLabels,
    renderer,
    graph: {
      nodes: [
        { id: 'buyer', label: 'Buyer', position: { x: -120, y: 0 } },
        { id: 'supplier', label: 'Supplier', position: { x: 120, y: 0 } }
      ],
      edges: [
        { id: 'trade', source: 'buyer', target: 'supplier', label: 'Trade' }
      ]
    },
    viewport: createViewport({
      width: container.clientWidth,
      height: container.clientHeight
    }),
    theme: {
      label: {
        fontSize: 16,
        maxWidth: 200,
        maxLines: 3,
        lineHeight: 21,
        backgroundPadding: 4
      }
    }
  })
  const describe = (id: string | undefined) => {
    const label = engine.getAdditionalLabels().find((item) => item.id === id)
    status.textContent = label
      ? `Label ${label.id}; owner edge ${label.ownerId}; ${label.text}`
      : 'Choose a relationship label'
    status.dataset.labelId = id ?? ''
    status.dataset.selectedOwner = engine
      .getInteractionState()
      .selectedEdgeIds.join(',')
    status.dataset.sourceVersion = String(engine.snapshot().version)
  }
  for (const label of additionalLabels) {
    const item = document.createElement('li')
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.labelId = label.id
    button.textContent = label.text
    button.addEventListener('click', () => {
      engine.setInteractionState({
        selectedEdgeIds: [label.ownerId],
        focusedEdgeId: label.ownerId
      })
      describe(label.id)
    })
    item.append(button)
    list.append(item)
  }
  engine.mount(container)
  const detach = attachGraphInput(container, engine, renderer, {
    onSelectionChange: (selection) => {
      engine.setInteractionState(selection)
      status.dataset.selectedOwner = selection.selectedEdgeIds.join(',')
    },
    onHoverChange: (pick) =>
      describe(
        pick?.type === 'node' || pick?.type === 'edge'
          ? (pick.label?.id as string | undefined)
          : undefined
      ),
    onClick: (pick) =>
      describe(
        pick?.type === 'node' || pick?.type === 'edge'
          ? (pick.label?.id as string | undefined)
          : undefined
      )
  })
  const resize = () => {
    engine.resize({
      width: container.clientWidth,
      height: container.clientHeight
    })
    engine.setViewport(
      fitBounds(engine.getViewport(), engine.store.getBounds(), {
        padding: 100
      })
    )
  }
  resize()
  const observer = new ResizeObserver(resize)
  observer.observe(container)
  describe(undefined)
  container.dataset.ready = 'true'
  window.addEventListener(
    'pagehide',
    () => {
      detach()
      observer.disconnect()
      engine.destroy()
    },
    { once: true }
  )
}
void mountAdditionalLabels()
