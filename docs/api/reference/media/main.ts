import { serializeRawGraph, snapshotToRawGraph } from '@graphspotlight/core'
import { createGraphEngine } from '@graphspotlight/engine'
import { createViewport } from '@graphspotlight/renderer'
import {
  defaultMapping,
  fieldNames,
  maxSource,
  type Draft,
  type Format,
  type Job,
  type Mapping,
  type Outcome,
  type Preview
} from './import-data'
import {
  createTheme,
  defaultPresentation,
  validatePresentation,
  type Presentation
} from './presentation'
import { createRecipe, type RecipeKind } from './recipes'
import { ProductRenderer } from '../../../shared/product-renderer.js'
import { productPaint } from '../../../shared/product-paint.js'
import { mountAppearance } from '../../../shared/product-appearance.js'
import { attachInvestigationTable } from '../../../shared/graph-table'
import '../../../shared/graph-table.css'
import '../../../shared/demo-shell.css'
import './style.css'

function required<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector)
  if (!element) throw new Error(`Missing import element: ${selector}`)
  return element
}

const graph = required<HTMLDivElement>('#graph')
const nodes = required<HTMLTextAreaElement>('#nodes')
const edges = required<HTMLTextAreaElement>('#edges')
const status = required<HTMLOutputElement>('#status')
const exportStatus = required<HTMLOutputElement>('#export-status')
const diagnostics = required<HTMLUListElement>('#issues')
const previewResult = required<HTMLDivElement>('#preview-result')
const previewButton = required<HTMLButtonElement>('#preview')
const importButton = required<HTMLButtonElement>('#import')
const cancelButton = required<HTMLButtonElement>('#cancel')
const retryButton = required<HTMLButtonElement>('#retry')
const exportButton = required<HTMLButtonElement>('#download-graph')
const recipe = required<HTMLTextAreaElement>('#recipe')
const labels = required<HTMLInputElement>('#labels')
const select = (id: string): HTMLSelectElement => required(`#${id}`)
const separator = select('delimiter')
const lifecycle = new AbortController()
const deadline = 10_000
const files: { nodes?: File; edges?: File } = {}
let lastAttempt: Job['action'] = 'import'
let config: Presentation = { ...defaultPresentation }
// Keep field choices local to their format; changing format must not reuse
// another parser's mapping or discard the user's choices on a return visit.
const formatMappings = new Map<Format, Mapping>()
let mappingFormat = separator.value as Format
let preview: Preview | undefined
let active: { worker: Worker; timeout: number } | undefined

const size = () => ({ width: graph.clientWidth, height: graph.clientHeight })
const engine = createGraphEngine({
  graph: { nodes: [] },
  renderer: new ProductRenderer(),
  viewport: createViewport(size()),
  theme: playgroundTheme()
})
engine.mount(graph)
const unmountAppearance = mountAppearance(
  document.documentElement,
  select('appearance'),
  matchMedia('(prefers-color-scheme: dark)'),
  () => localStorage,
  applyTheme
)
const graphTable = attachInvestigationTable(
  required('#current-graph-table'),
  engine,
  {
    showAnalysisResults: false,
    showEndpoints: true
  }
)

function fitGraph(): void {
  engine.fitToView({ padding: 24, extent: 'rendered' })
}

const observer = new ResizeObserver(() => {
  engine.resize(size())
  fitGraph()
})
observer.observe(graph)

function on(element: EventTarget, type: string, callback: EventListener): void {
  element.addEventListener(type, callback, { signal: lifecycle.signal })
}

function clearIssues(): void {
  diagnostics.replaceChildren()
  diagnostics.hidden = true
}

function updateAvailability(): void {
  required('#cancel-help').textContent = active
    ? 'Cancel stops local processing and keeps the current graph.'
    : 'Cancel is unavailable: nothing is processing.'
  required('#retry-help').textContent = active
    ? 'Retry is unavailable while processing locally.'
    : retryButton.disabled
      ? 'Retry is unavailable: no failed or cancelled attempt.'
      : 'Retry repeats the last action with the current input.'
}

function showIssues(issues: string[]): HTMLButtonElement {
  diagnostics.replaceChildren(
    ...issues.map((issue) => {
      const item = document.createElement('li')
      item.textContent = issue
      return item
    })
  )
  diagnostics.hidden = false
  status.value = `Import rejected. Current graph retained.${issues[0] ? ` ${issues[0]}` : ''}`
  retryButton.disabled = false
  updateAvailability()
  return retryButton
}

function populate(
  id: keyof Mapping,
  columns: readonly string[],
  optional: boolean
): void {
  const element = select(id)
  const previous = element.value
  const fallback = defaultMapping[id]
  element.replaceChildren(
    new Option(optional ? 'None' : 'Choose a field', ''),
    ...columns.map((column) => new Option(column, column))
  )
  element.value = columns.includes(previous)
    ? previous
    : columns.includes(fallback)
      ? fallback
      : ''
}

function showPreview(): void {
  const focused = previewResult.querySelector<HTMLDivElement>(
    '.preview-table:focus'
  )
  const scrollLeft = focused?.scrollLeft ?? 0
  const scrollTop = focused?.scrollTop ?? 0
  const tables = preview ? Object.entries(preview) : []
  previewResult.hidden = !preview
  previewResult.replaceChildren(
    ...tables.map(([name, data]) => {
      const table = name as keyof Preview
      const section = document.createElement('section')
      const heading = document.createElement('h2')
      heading.textContent = `${table === 'nodes' ? 'Nodes' : 'Edges'} preview · ${data.rows.length} of ${data.count} rows`
      section.append(heading)
      if (!data.rows.length) return section
      const mapped = fieldNames[table]
        .map((field) => select(field).value)
        .filter(Boolean)
      const columns = [...new Set([...mapped, ...data.columns])].slice(0, 12)
      const wrapper = document.createElement('div')
      wrapper.id = `preview-${table}-records`
      wrapper.className = 'preview-table'
      wrapper.tabIndex = 0
      wrapper.setAttribute('role', 'region')
      wrapper.setAttribute('aria-label', `${table} records`)
      const grid = document.createElement('table')
      const head = grid.createTHead().insertRow()
      for (const name of [
        separator.value === 'json' ? 'Row' : 'Line',
        ...columns
      ]) {
        const header = document.createElement('th')
        header.scope = 'col'
        header.textContent = name
        head.append(header)
      }
      const body = grid.createTBody()
      for (const row of data.rows) {
        const cells = body.insertRow()
        cells.insertCell().textContent = String(row.line)
        for (const name of columns)
          cells.insertCell().textContent = Object.hasOwn(row.values, name)
            ? row.values[name]
            : '—'
      }
      wrapper.append(grid)
      section.append(wrapper)
      return section
    })
  )
  if (!focused) return

  const replacement = document.getElementById(focused.id)
  if (replacement) {
    replacement.scrollTo(scrollLeft, scrollTop)
    replacement.focus({ preventScroll: true })
  } else {
    previewButton.focus()
  }
}

function readMapping(): Mapping {
  return {
    'node-id': select('node-id').value,
    'node-label': select('node-label').value,
    'edge-source': select('edge-source').value,
    'edge-target': select('edge-target').value,
    'edge-id': select('edge-id').value,
    'edge-label': select('edge-label').value,
    'edge-directed': select('edge-directed').value
  }
}

function restoreMapping(mapping: Mapping): void {
  for (const field of Object.keys(defaultMapping) as (keyof Mapping)[]) {
    const value = mapping[field]
    const optional = !['node-id', 'edge-source', 'edge-target'].includes(field)
    select(field).replaceChildren(
      new Option(optional ? 'None' : 'Choose a field', ''),
      ...(value ? [new Option(value, value)] : [])
    )
    select(field).value = value
  }
}

function readConfig(): Presentation {
  return validatePresentation({
    version: 1,
    layout: select('layout').value,
    theme: select('theme').value,
    nodeRadius: Number(select('radius').value),
    showLabels: labels.checked
  })
}

function readDraft(): Draft {
  return {
    format: separator.value as Format,
    nodes: files.nodes ?? nodes.value,
    edges: files.edges ?? edges.value
  }
}

function updateRecipe(): void {
  recipe.value = createRecipe(select('recipe-kind').value as RecipeKind, config)
}

function playgroundTheme() {
  const palette = createTheme(config)
  const { page, outline, edge, text } = productPaint()
  return {
    backgroundColor: page,
    node: { ...palette.node, stroke: outline },
    edge: { ...palette.edge, stroke: edge },
    label: { ...palette.label, fill: text }
  }
}

function applyTheme(): void {
  const theme = playgroundTheme()
  engine.setStyleRules({
    nodes: [
      {
        id: 'playground-node',
        appearance: { node: theme.node, label: theme.label }
      }
    ],
    edges: [
      {
        id: 'playground-edge',
        appearance: { edge: theme.edge, label: theme.label }
      }
    ]
  })
}

function stopJob(): boolean {
  if (!active) return false
  clearTimeout(active.timeout)
  active.worker.terminate()
  active = undefined
  cancelButton.disabled = true
  updateAvailability()
  return true
}

function cancelJob(): void {
  if (!active) return
  const restoreFocus = document.activeElement === cancelButton
  stopJob()
  status.value = 'Processing cancelled. Current graph retained.'
  retryButton.disabled = false
  updateAvailability()
  if (restoreFocus) retryButton.focus()
}

function finishJob(finish: () => HTMLElement): void {
  const cancelWasFocused = document.activeElement === cancelButton
  const stopped = stopJob()
  let nextControl: HTMLElement
  try {
    nextControl = finish()
  } catch (error) {
    nextControl = showIssues([
      error instanceof Error ? error.message : String(error)
    ])
  }
  if (stopped && cancelWasFocused) nextControl.focus()
}

function complete(job: Job, outcome: Outcome): HTMLElement {
  if (!outcome.ok) return showIssues(outcome.issues)
  if ('preview' in outcome) {
    preview = outcome.preview
    for (const table of ['nodes', 'edges'] as const) {
      for (const field of fieldNames[table]) {
        populate(
          field,
          preview[table].columns,
          !['node-id', 'edge-source', 'edge-target'].includes(field)
        )
      }
    }
    showPreview()
    status.value = 'Review the preview and field mappings, then import.'
    return importButton
  }
  if (job.action === 'preview') return importButton
  engine.loadGraph(outcome.graph)
  if (job.action === 'import') graphTable.clearFilter()
  config = job.config
  applyTheme()
  fitGraph()
  graph.dataset.version = String(engine.store.getVersion())
  graph.dataset.nodeIds = JSON.stringify(
    engine.store.getNodes().map((node) => node.id)
  )
  const count = engine.store.getEdges().length
  status.value =
    job.action === 'import'
      ? `Imported ${engine.store.getNodes().length} nodes and ${count} ${count === 1 ? 'edge' : 'edges'}.`
      : 'Presentation applied.'
  exportButton.disabled = false
  required('#download-help').textContent =
    'Download graph saves the last successfully imported graph, even if a later import fails.'
  updateRecipe()
  return job.action === 'import' ? importButton : select('layout')
}

function run(action: Job['action']): void {
  stopJob()
  lastAttempt = action
  clearIssues()
  retryButton.disabled = true
  updateAvailability()
  try {
    const draft = readDraft()
    const usesEdges = draft.format !== 'json'
    if (action !== 'display') {
      for (const source of usesEdges
        ? [draft.nodes, draft.edges]
        : [draft.nodes]) {
        if (
          typeof source === 'string'
            ? source.length > maxSource
            : source.size > maxSource
        ) {
          throw new Error(
            'Input exceeds the 256 KiB file or 262,144 character text limit.'
          )
        }
      }
    }
    const job: Job =
      action === 'display'
        ? {
            action,
            graph: snapshotToRawGraph(engine.snapshot()),
            config: readConfig()
          }
        : action === 'import'
          ? { action, draft, mapping: readMapping(), config: readConfig() }
          : { action, draft }
    const worker = new Worker(new URL('./import-worker.ts', import.meta.url), {
      type: 'module'
    })
    active = {
      worker,
      timeout: window.setTimeout(() => {
        finishJob(() =>
          showIssues([
            'Processing exceeded the 10-second limit. Try a smaller input.'
          ])
        )
      }, deadline)
    }
    cancelButton.disabled = false
    updateAvailability()
    status.value = 'Processing locally…'
    worker.onmessage = (event: MessageEvent<Outcome>) => {
      if (active?.worker !== worker) return
      finishJob(() => complete(job, event.data))
    }
    const workerFailed = () => {
      if (active?.worker !== worker) return
      finishJob(() =>
        showIssues(['Local processing failed. Retry or reset the input.'])
      )
    }
    worker.onerror = workerFailed
    worker.onmessageerror = workerFailed
    worker.postMessage(job)
  } catch (error) {
    finishJob(() =>
      showIssues([error instanceof Error ? error.message : String(error)])
    )
  }
}

function clearPreview(): void {
  preview = undefined
  showPreview()
}

function formatChanged(): void {
  const format = separator.value as Format
  if (format !== mappingFormat) {
    formatMappings.set(mappingFormat, readMapping())
    const saved = formatMappings.get(format)
    restoreMapping(
      saved ??
        (format === 'json'
          ? defaultMapping
          : { ...defaultMapping, 'edge-id': '', 'edge-label': '' })
    )
    mappingFormat = format
    clearIssues()
    status.value = saved
      ? 'Saved field mappings restored for this format. Read columns to review the current input before importing.'
      : 'Default field mappings selected for this format. Read columns to review custom fields before importing.'
  }
  const json = format === 'json'
  required<HTMLElement>('#edge-input').hidden = json
  required('#node-heading').textContent = json ? 'Graph data' : 'Nodes'
  required('#node-text-label').textContent = json ? 'Graph JSON' : 'Node table'
  required('#node-file-label').textContent = json
    ? 'Choose or drop a JSON graph file'
    : 'Choose or drop a node file'
  clearPreview()
}

function clearFile(table: keyof typeof files): void {
  delete files[table]
  const id = table === 'nodes' ? 'node' : 'edge'
  required<HTMLInputElement>(`#${id}-file`).value = ''
  required(`#${id}-filename`).textContent = ''
}

function attachFileControls(
  table: keyof typeof files,
  input: HTMLTextAreaElement
): void {
  const id = table === 'nodes' ? 'node' : 'edge'
  const chooser = required<HTMLInputElement>(`#${id}-file`)
  const setFile = (file: File) => {
    cancelJob()
    clearIssues()
    files[table] = file
    input.value = ''
    required(`#${id}-filename`).textContent = file.name
    const extension = file.name.split('.').pop()?.toLowerCase()
    if (table === 'nodes' && extension === 'json') separator.value = 'json'
    else if (extension === 'tsv') separator.value = 'tab'
    else if (extension === 'csv') separator.value = ','
    formatChanged()
    run('preview')
  }
  on(chooser, 'change', () => {
    if (chooser.files?.[0]) setFile(chooser.files[0])
  })
  const drop = required(`#${id}-drop`)
  on(drop, 'dragover', (event) => {
    if ((event as DragEvent).dataTransfer?.types.includes('Files'))
      event.preventDefault()
  })
  on(drop, 'drop', (event) => {
    event.preventDefault()
    const dropped = (event as DragEvent).dataTransfer?.files
    if (dropped?.length === 1) {
      chooser.value = ''
      setFile(dropped[0])
    } else {
      cancelJob()
      showIssues(['Choose one local file for this input.'])
    }
  })
  on(input, 'input', () => {
    cancelJob()
    clearFile(table)
    clearPreview()
  })
}

function example(): void {
  clearFile('nodes')
  clearFile('edges')
  const format = separator.value
  const delimiter = format === 'tab' ? '\t' : format
  nodes.value =
    format === 'json'
      ? JSON.stringify(
          {
            nodes: [
              { id: 'api', label: 'API' },
              { id: 'worker', label: 'Worker' },
              { id: 'db', label: 'Database' }
            ],
            edges: [
              { source: 'api', target: 'worker' },
              { source: 'worker', target: 'db' }
            ]
          },
          null,
          2
        )
      : ['id,label', 'api,API', 'worker,Worker', 'db,Database']
          .join('\n')
          .replaceAll(',', delimiter)
  edges.value = ['source,target', 'api,worker', 'worker,db']
    .join('\n')
    .replaceAll(',', delimiter)
  formatChanged()
  restoreMapping({ ...defaultMapping, 'edge-id': '', 'edge-label': '' })
}

function reset(): void {
  separator.value = ','
  select('layout').value = defaultPresentation.layout
  select('theme').value = defaultPresentation.theme
  select('radius').value = String(defaultPresentation.nodeRadius)
  labels.checked = defaultPresentation.showLabels
  example()
  formatMappings.clear()
  run('import')
}

function download(name: string, text: string): void {
  const url = URL.createObjectURL(
    new Blob([text], { type: 'application/json' })
  )
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

attachFileControls('nodes', nodes)
attachFileControls('edges', edges)
for (const field of Object.keys(defaultMapping)) {
  on(select(field), 'change', () => {
    cancelJob()
    showPreview()
  })
}
on(separator, 'change', () => {
  cancelJob()
  formatChanged()
})
on(previewButton, 'click', () => run('preview'))
on(required('#example'), 'click', () => {
  example()
  run('preview')
})
on(importButton, 'click', () => run('import'))
on(cancelButton, 'click', cancelJob)
on(retryButton, 'click', () => {
  if (document.activeElement === retryButton) importButton.focus()
  run(lastAttempt)
})
on(required('#reset'), 'click', reset)
on(required('#presentation'), 'change', () => {
  const next = readConfig()
  if (next.layout !== config.layout) run('display')
  else {
    cancelJob()
    config = next
    applyTheme()
    updateRecipe()
  }
})
on(select('recipe-kind'), 'change', updateRecipe)
on(required('#copy'), 'click', async () => {
  try {
    await navigator.clipboard.writeText(recipe.value)
    exportStatus.value = 'Recipe copied.'
  } catch {
    recipe.focus()
    recipe.select()
    exportStatus.value = 'Recipe selected. Copy it using your browser.'
  }
})
on(required('#download-config'), 'click', () =>
  download('graphspotlight-presentation.json', JSON.stringify(config, null, 2))
)
on(exportButton, 'click', () => {
  try {
    download(
      'graph.json',
      serializeRawGraph(snapshotToRawGraph(engine.snapshot()), { space: 2 })
    )
  } catch (error) {
    exportStatus.value = error instanceof Error ? error.message : String(error)
  }
})
on(window, 'pagehide', (event) => {
  if ((event as PageTransitionEvent).persisted) {
    cancelJob()
    return
  }
  stopJob()
  unmountAppearance()
  lifecycle.abort()
  observer.disconnect()
  graphTable.dispose()
  engine.destroy()
})

updateRecipe()
reset()
// The Storybook frame starts with a larger sample than the full page.
if (document.documentElement.dataset.storybookEmbed) {
  nodes.value = `id,label
farm,Farm
mill,Flour mill
dairy,Dairy
bakery,Bakery
cafe,Café
market,Market
school,School`
  edges.value = `source,target
farm,mill
farm,dairy
mill,bakery
dairy,bakery
dairy,cafe
bakery,cafe
bakery,market
bakery,school`
  run('import')
}
