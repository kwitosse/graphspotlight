import { legacyFixture, nestedFixture } from './fixtures.js'
import { parseTemplateDocument, sidecarKey, TemplateError } from './profile.js'
import { openTemplate, writeTemplate, type TemplateBundle } from './sidecar.js'

const get = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T
const xml = get<HTMLTextAreaElement>('xml')
const sidecar = get<HTMLTextAreaElement>('sidecar')
const xmlOut = get<HTMLTextAreaElement>('xml-out')
const sidecarOut = get<HTMLTextAreaElement>('sidecar-out')
const status = get('status')
const exportButton = get<HTMLButtonElement>('export')
const buttons = ['legacy', 'nested', 'open', 'export'].map((id) =>
  get<HTMLButtonElement>(id)
)
let opened: TemplateBundle | undefined

xml.value = legacyFixture
status.textContent = 'Ready to open the legacy example.'

async function run(action: () => Promise<void>) {
  for (const button of buttons) button.disabled = true
  try {
    await action()
  } catch (error) {
    status.textContent =
      error instanceof TemplateError
        ? `${error.code}: ${error.message}`
        : 'The template operation failed.'
  } finally {
    for (const button of buttons) button.disabled = false
    exportButton.disabled = opened === undefined
  }
}

get('legacy').onclick = () => {
  xml.value = legacyFixture
  sidecar.value = ''
  status.textContent = 'Legacy example ready to open.'
}
get('nested').onclick = () =>
  void run(async () => {
    const { document } = parseTemplateDocument(legacyFixture)
    const pair = await writeTemplate({
      document: {
        ...document,
        graphData: { ...document.graphData, [sidecarKey]: true }
      },
      structure: nestedFixture
    })
    xml.value = pair.xml
    sidecar.value = pair.sidecar ?? ''
    status.textContent = 'Nested example ready to open.'
  })
get('open').onclick = () =>
  void run(async () => {
    const candidate = await openTemplate(xml.value, sidecar.value || undefined)
    opened = candidate
    get('accepted').textContent = JSON.stringify(
      {
        graph: candidate.document.graph,
        graphData: candidate.document.graphData,
        structure: candidate.structure
      },
      null,
      2
    )
    xmlOut.value = sidecarOut.value = ''
    const { nodes, edges } = candidate.document.graph
    const summary = `${nodes.length} nodes, ${edges?.length ?? 0} edges.`
    status.textContent =
      candidate.migratedFrom === 1
        ? `Migrated profile 1 to 2. ${summary}`
        : `Opened profile 2${candidate.structure ? ' with verified sidecar' : ''}. ${summary}`
  })
exportButton.onclick = () =>
  void run(async () => {
    if (!opened) return
    const exported = await writeTemplate(opened)
    xmlOut.value = exported.xml
    sidecarOut.value = exported.sidecar ?? ''
    status.textContent = exported.sidecar
      ? 'GraphML and sidecar ready.'
      : 'GraphML ready.'
  })
