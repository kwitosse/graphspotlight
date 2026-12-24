import { networkTheme, addServiceMarks } from '../../../shared/quick-start.js'
import {
  parseGraphMl,
  serializeGraphMl,
  type GraphMlDocument,
  type GraphMlValues
} from '@graphspotlight/adapter-graphml'
import { createGraphEngine } from '@graphspotlight/engine'
import {
  createCircularLayout,
  createHierarchicalLayout
} from '@graphspotlight/layouts'
import { DemoShellRenderer } from '../../../shared/demo-shell.js'
import './style.css'
import '../../../shared/exchange-frame.css'
import { frameSample } from './frame-sample.js'
function required<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector)
  if (!element) throw Error(`Missing ${selector}`)
  return element
}
const source = required<HTMLTextAreaElement>('#xml'),
  exported = required<HTMLTextAreaElement>('#exported'),
  status = required<HTMLOutputElement>('#status'),
  evidence = required<HTMLPreElement>('#evidence'),
  surface = required<HTMLDivElement>('#graph')
const fixture = `<?xml version="1.0" encoding="UTF-8"?>
<graphml xmlns="http://graphml.graphdrawing.org/xmlns">
  <key id="name" for="node" attr.name="Service name" attr.type="string"/>
  <key id="capacity" for="node" attr.type="long"/>
  <key id="enabled" for="all" attr.type="boolean"><default>true</default></key>
  <key id="weight" for="edge" attr.type="double"/>
  <graph id="services" edgedefault="directed">
    <node id="001"><data key="name">Gateway</data><data key="capacity">9223372036854775807</data></node>
    <node id="api"><data key="name">API</data></node>
    <node id="queue"><data key="name">Queue</data></node>
    <edge id="001" source="001" target="api"><data key="weight">0.5</data></edge>
    <edge id="parallel" source="001" target="api"/>
    <edge id="self" source="api" target="api"/>
    <edge id="peer" source="api" target="queue" directed="false"/>
  </graph>
</graphml>`
// The Storybook frame shows a larger file and follows each change in it.
const inStorybook = Boolean(document.documentElement.dataset.storybookEmbed)
source.value = inStorybook ? frameSample : fixture
let exchangeDocument: GraphMlDocument | undefined
let importGeneration = 0
const renderer = new DemoShellRenderer<GraphMlValues, GraphMlValues>()
if (!inStorybook) addServiceMarks(renderer)
const engine = createGraphEngine<GraphMlValues, GraphMlValues>({
  renderer,
  layout: inStorybook
    ? createHierarchicalLayout({
        direction: 'LR',
        rankSpacing: 130,
        nodeSpacing: 90
      })
    : createCircularLayout({ radius: 130 }),
  graph: { nodes: [] },
  theme: inStorybook
    ? { ...networkTheme, node: { ...networkTheme.node, radius: 14 } }
    : networkTheme
})
engine.mount(surface)
function snapshotEvidence(): void {
  surface.dataset.snapshot = JSON.stringify(engine.snapshot())
  surface.dataset.viewport = JSON.stringify(engine.getViewport())
}
const detach = engine.onLifecycle('render:after', snapshotEvidence)
async function importGraph(): Promise<void> {
  const generation = ++importGeneration
  status.dataset.state = 'loading'
  const result = parseGraphMl(source.value)
  if (!result.ok) {
    status.value = inStorybook
      ? 'This file cannot be read yet. The graph keeps its last version.'
      : 'Import rejected. The displayed source, version and Canvas are retained.'
    status.dataset.state = 'error'
    evidence.textContent = JSON.stringify(result, null, 2)
    return
  }
  // Display-only mapping is explicit application work. Keep the exchange
  // document separate from the engine's labels and layout positions.
  exchangeDocument = result.document
  engine.loadGraph({
    nodes: result.document.graph.nodes.map((node) => ({
      ...node,
      label: String(node.data?.name ?? node.label ?? node.id)
    })),
    edges: result.document.graph.edges
  })
  // Keep the download in step with the edited text.
  if (inStorybook) exportGraph()
  try {
    await engine.runLayout({ fitToView: { padding: 36, extent: 'rendered' } })
  } catch (error) {
    if (generation === importGeneration) {
      status.value =
        'Layout failed after importing the validated graph: ' + String(error)
      status.dataset.state = 'error'
    }
    return
  }
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  if (generation !== importGeneration) return
  status.value = `Imported ${result.document.graph.nodes.length} service nodes and ${result.document.graph.edges?.length ?? 0} original edges; schema and effective scalar values retained.`
  if (inStorybook) {
    status.value = `${result.document.graph.nodes.length} nodes and ${result.document.graph.edges?.length ?? 0} connections read from the file.`
  }
  status.dataset.state = 'ready'
  evidence.textContent = JSON.stringify(result, null, 2)
  snapshotEvidence()
}
required('#import').addEventListener('click', () => void importGraph())
required('#invalid').addEventListener('click', () => {
  source.value = fixture.replace(
    '<node id="api">',
    '<node id="api"><port name="input"/>'
  )
  void importGraph()
})
required('#restore').addEventListener('click', () => {
  source.value = fixture
  void importGraph()
})
function exportGraph(): void {
  if (!exchangeDocument) return
  const before = JSON.stringify(engine.snapshot()),
    camera = JSON.stringify(engine.getViewport()),
    result = serializeGraphMl(exchangeDocument)
  if (!result.ok) {
    status.value = 'Export rejected.'
    evidence.textContent = JSON.stringify(result, null, 2)
    return
  }
  exported.value = result.xml
  exported.dataset.sourceUnchanged = String(
    before === JSON.stringify(engine.snapshot())
  )
  exported.dataset.cameraUnchanged = String(
    camera === JSON.stringify(engine.getViewport())
  )
  const download = required<HTMLAnchorElement>('#download')
  download.href =
    'data:application/graphml+xml;charset=utf-8,' +
    encodeURIComponent(result.xml)
  download.hidden = false
  status.value =
    'Export ready: original textual IDs, directions, typed scalars and defaults. Display labels/positions are separate.'
}
required('#export').addEventListener('click', exportGraph)
if (inStorybook) source.addEventListener('input', () => void importGraph())
required<HTMLInputElement>('#file').addEventListener(
  'change',
  async (event) => {
    const file = (event.currentTarget as HTMLInputElement).files?.[0]
    if (!file) return
    if (file.size > 2097152) {
      status.value = 'File exceeds the 2 MiB input budget.'
      status.dataset.state = 'error'
      return
    }
    try {
      source.value = new TextDecoder('utf-8', { fatal: true }).decode(
        await file.arrayBuffer()
      )
      await importGraph()
    } catch {
      status.value = 'File is not valid UTF-8; displayed graph retained.'
      status.dataset.state = 'error'
    }
  }
)
window.addEventListener(
  'pagehide',
  () => {
    detach()
    engine.destroy()
  },
  { once: true }
)
void importGraph()
