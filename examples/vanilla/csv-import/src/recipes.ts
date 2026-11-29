import {
  createTheme,
  fit,
  layouts,
  validatePresentation,
  type Presentation
} from './presentation'

export type RecipeKind = 'vanilla' | 'react'

export function createRecipe(kind: RecipeKind, value: Presentation): string {
  const config = validatePresentation(value)
  const { factory, options } = layouts[config.layout]
  const common = `import { parseRawGraphJson } from '@graphspotlight/core'
import { ${factory} } from '@graphspotlight/layouts'
`
  const imports =
    kind === 'react'
      ? `import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { Graph } from '@graphspotlight/react'
`
      : `import { createGraphEngine } from '@graphspotlight/engine'
import { CanvasGraphRenderer, createViewport, fitBounds } from '@graphspotlight/renderer'
`
  const setup =
    kind === 'react'
      ? `const root = createRoot(container)
function display(graph) {
  root.render(createElement(Graph, {
    graph, layout, theme, fitToViewOnLayout: fit,
    style: { width: '100%', height: '100%' },
    ariaLabel: 'Imported graph'
  }))
}
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) root.unmount()
})
`
      : `const size = () => ({ width: container.clientWidth, height: container.clientHeight })
const engine = createGraphEngine({
  graph: { nodes: [] }, renderer: new CanvasGraphRenderer(),
  layout, theme, viewport: createViewport(size())
})
engine.mount(container)
const observer = new ResizeObserver(() => {
  engine.resize(size())
  engine.setViewport(fitBounds(engine.getViewport(), engine.store.getBounds(), fit))
})
observer.observe(container)
async function display(graph) {
  engine.loadGraph(graph)
  await engine.runLayout({ fitToView: fit })
}
window.addEventListener('pagehide', (event) => {
  if (event.persisted) return
  observer.disconnect()
  engine.destroy()
})
`

  return `${common}${imports}
const layout = ${factory}(${JSON.stringify(options)})
const theme = ${JSON.stringify(createTheme(config), null, 2)}
const fit = ${JSON.stringify(fit)}
const container = document.querySelector('#graph')
const input = document.querySelector('#recipe-input')
const status = document.querySelector('#recipe-status')
const availability = document.createElement('p')
availability.id = 'recipe-file-availability'
input.after(availability)
input.setAttribute('aria-describedby', [input.getAttribute('aria-describedby'), availability.id].filter(Boolean).join(' '))
${setup}
input.addEventListener('change', async () => {
  const file = input.files[0]
  if (!file) return
  input.disabled = true
  availability.textContent = 'Choose another file after this local graph finishes loading.'
  try {
    const graph = parseRawGraphJson(await file.text())
    await display(graph)
    status.textContent = \`Loaded \${graph.nodes.length} nodes and \${graph.edges?.length ?? 0} edges.\`
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : String(error)
  } finally {
    input.disabled = false
    availability.textContent = ''
    input.value = ''
  }
})
`
}
