/// <reference types="vite/client" />
import type { GraphId } from '@graphspotlight/core'
import {
  colors,
  darkColors,
  dependencyGraphLabel,
  dependencyText,
  firstDependency,
  graph,
  prefersDark,
  watchColorScheme,
  withPayments,
  type StarterGraph
} from '../../../shared/quick-start'
import { mountGraph } from './mount-graph'
import './style.css'

const container = document.querySelector<HTMLElement>('#graph')!
const output = document.querySelector<HTMLOutputElement>('#clicked')!
const status = document.querySelector<HTMLElement>('#updated-text')!
const inspect = document.querySelector<HTMLButtonElement>('#inspect')!
const payments = document.querySelector<HTMLButtonElement>('#payments')!
const dependencyButtons = new Map<GraphId, HTMLButtonElement>([
  [firstDependency, inspect]
])
let data: StarterGraph = graph
let selected: GraphId | undefined
const show = (id: GraphId | undefined) => {
  selected = id
  output.value =
    id === undefined ? 'Select a dependency.' : dependencyText(data, id)
  for (const [edgeId, button] of dependencyButtons) {
    button.setAttribute('aria-pressed', String(edgeId === id))
  }
}
const report = (error: unknown) => {
  output.textContent = String(error)
}

// The theme is fixed per engine, so a color-scheme change mounts a new one.
const mount = (dark: boolean) => {
  const next = mountGraph(container, data, show, dark ? darkColors : colors)
  void next.ready.catch(report)
  return next
}

try {
  let view = mount(prefersDark())
  const stopWatching = watchColorScheme((dark) => {
    const keep = selected
    view.dispose()
    view = mount(dark)
    if (keep !== undefined) view.selectDependency(keep)
  })
  const controls = new AbortController()
  const options = { signal: controls.signal }
  function bindDependencyButton(id: GraphId, button: HTMLButtonElement) {
    button.setAttribute('aria-pressed', String(selected === id))
    button.addEventListener('click', () => view.selectDependency(id), options)
  }
  function appendDependencyButtons() {
    for (const { id } of data.edges) {
      if (dependencyButtons.has(id)) continue
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = `Inspect ${dependencyText(data, id)}`
      bindDependencyButton(id, button)
      dependencyButtons.set(id, button)
      output.before(button)
    }
  }
  bindDependencyButton(firstDependency, inspect)
  appendDependencyButtons()
  payments.addEventListener(
    'click',
    () => {
      try {
        view.load(withPayments)
        data = withPayments
        container.setAttribute('aria-label', dependencyGraphLabel(data))
        appendDependencyButtons()
        status.textContent = 'Payments added.'
        if (document.activeElement === payments) {
          inspect.focus({ preventScroll: true })
        }
        payments.disabled = true
      } catch (error) {
        report(error)
      }
    },
    options
  )
  const dispose = () => {
    controls.abort()
    stopWatching()
    view.dispose()
  }
  window.addEventListener(
    'pagehide',
    (event) => {
      if (!event.persisted) dispose()
    },
    options
  )
  import.meta.hot?.dispose(dispose)
} catch (error) {
  report(error)
}
