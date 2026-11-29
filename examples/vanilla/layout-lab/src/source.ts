import type { RawGraph } from '@graphspotlight/core'
import type { LabMode, LabSettings } from './recipe.js'
import recipeSource from './recipe.ts?raw'

export interface LabRecipeInput {
  readonly graph: RawGraph
  readonly settings: LabSettings
  readonly mode: LabMode
  readonly grow: boolean
  readonly dark: boolean
}

type Framework = 'vanilla' | 'react'

export function createLabSource(
  framework: Framework,
  input: LabRecipeInput
): string {
  const imports =
    framework === 'react'
      ? `import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { Graph, type GraphRef } from '@graphspotlight/react'
import type { GraphEngine } from '@graphspotlight/engine'`
      : `import { createGraphEngine, type GraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer, createViewport } from '@graphspotlight/renderer'`
  const setup =
    framework === 'react'
      ? `const root = createRoot(container)
root.render(createElement(Graph, {
  graph, theme: consumerTheme, defaultViewport: { zoom: 0.6 },
  style: { width: '100%', height: '100%' },
  onReady: (ref: GraphRef) => connect(ref.getEngine()!)
}))
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) root.unmount()
})`
      : `const dimensions = { width: container.clientWidth, height: container.clientHeight }
const engine = createGraphEngine({
  graph, theme: consumerTheme, renderer: new CanvasGraphRenderer(),
  viewport: createViewport({ ...dimensions, zoom: 0.6 })
})
engine.mount(container)
connect(engine)
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) engine.destroy()
})`
  return `// Layout Lab · place this entry in a Graphora consumer with a #graph container.
${imports}
${recipeSource}
const { graph, settings, mode, grow, dark }: { graph: RawGraph, settings: LabSettings, mode: LabMode, grow: boolean, dark: boolean } = ${JSON.stringify(input, null, 2)}
const consumerTheme = dark ? { ...labTheme, backgroundColor: '#11110f' } : labTheme
const container = document.querySelector<HTMLElement>('#graph')!
const controls = document.createElement('div')
const status = document.createElement('p')
status.setAttribute('role', 'status')
const availability = document.createElement('p')
availability.id = 'lab-availability'
container.before(controls, status, availability)
function button(label: string, action: () => void) {
  const control = document.createElement('button')
  control.type = 'button'
  control.textContent = label
  controls.append(control)
  control.addEventListener('click', action)
  return control
}
function connect(engine: GraphEngine) {
  engine.setStyleRules(labCardStyles(settings.pins, grow, dark))
  let job: ReturnType<GraphEngine['startLayoutPreview']> | undefined
  function setTerminal(text: string) {
    status.textContent = text
    status.dataset.positions = JSON.stringify(job?.getState().positions ?? [])
    apply.disabled = job?.getState().status !== 'preview'
    discard.disabled = apply.disabled && job?.getState().status !== 'computing'
    // Say why a control is unavailable instead of only disabling it.
    availability.textContent = [
      apply.disabled ? 'Apply needs a finished preview.' : '',
      discard.disabled ? 'Discard needs a running or shown preview.' : ''
    ].filter(Boolean).join(' ')
    for (const control of [apply, discard]) {
      if (control.disabled) control.setAttribute('aria-describedby', availability.id)
      else control.removeAttribute('aria-describedby')
    }
  }
  button('Preview', () => {
    job?.discard()
    const next = engine.startLayoutPreview(
      createLabComparison(settings, mode, () => {}), labPreviewOptions
    )
    job = next
    setTerminal('Computing…')
    void next.finished.catch(() => undefined)
    void next.ready.then(
      () => { if (job === next) setTerminal('Preview ready') },
      (error: unknown) => { if (job === next) setTerminal(String(error)) }
    )
  })
  const apply = button('Apply', () => {
    void job?.apply().then(
      () => setTerminal('Applied'),
      (error: unknown) => setTerminal(String(error))
    )
  })
  const discard = button('Discard', () => {
    job?.discard()
    job = undefined
    setTerminal('Discarded')
  })
  setTerminal('Choose Preview')
}
${setup}
`
}

export function attachLabSource(
  readInput: () => LabRecipeInput,
  signal: AbortSignal
) {
  const panel = document.querySelector<HTMLDetailsElement>('#lab-source')!
  const language =
    document.querySelector<HTMLSelectElement>('#source-framework')!
  const output = document.querySelector<HTMLElement>('#source-content')!
  const status = document.querySelector<HTMLElement>('#source-status')!
  const refresh = () => {
    if (panel.open)
      output.textContent = createLabSource(
        language.value as Framework,
        readInput()
      )
  }
  panel.addEventListener('toggle', refresh, { signal })
  language.addEventListener('change', refresh, { signal })
  const selectSource = () => {
    const selection = window.getSelection()
    if (!selection) return false
    const range = document.createRange()
    range.selectNodeContents(output)
    selection.removeAllRanges()
    selection.addRange(range)
    return true
  }
  const manual = () => {
    const selected = selectSource()
    status.textContent = selected
      ? 'Copy is unavailable here. The source text is selected; press Ctrl+C or ⌘C to copy it.'
      : 'Copy is unavailable here. Select the source text to copy it manually.'
  }
  document.querySelector('#copy-source')!.addEventListener(
    'click',
    () => {
      refresh()
      const text = output.textContent ?? ''
      let pending: Promise<void>
      try {
        // Missing API (insecure origin, older browser) throws synchronously.
        pending = navigator.clipboard.writeText(text)
      } catch {
        manual()
        return
      }
      void pending.then(() => {
        status.textContent = 'Recipe copied.'
      }, manual)
    },
    { signal }
  )
  document.querySelector('#select-source')!.addEventListener(
    'click',
    () => {
      refresh()
      status.textContent = selectSource()
        ? 'Source text selected. Press Ctrl+C or ⌘C to copy it.'
        : 'Select the source text to copy it manually.'
    },
    { signal }
  )
  return refresh
}
