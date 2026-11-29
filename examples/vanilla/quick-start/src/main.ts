/// <reference types="vite/client" />
import type { GraphId, RawGraph } from '@graphspotlight/core'
import {
  colors,
  darkColors,
  dependencyText,
  firstDependency,
  graph,
  prefersDark,
  watchColorScheme,
  withPayments
} from '../../../shared/quick-start'
import { mountGraph } from './mount-graph'
import './style.css'

const container = document.querySelector<HTMLElement>('#graph')!
const output = document.querySelector<HTMLOutputElement>('#clicked')!
const status = document.querySelector<HTMLElement>('#updated-text')!
let data: RawGraph = graph
let selected: GraphId | undefined
const show = (id: GraphId | undefined) => {
  selected = id
  output.value =
    id === undefined ? 'Select a dependency.' : dependencyText(data, id)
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
  const inspect = document.querySelector<HTMLButtonElement>('#inspect')!
  inspect.addEventListener(
    'click',
    () => view.selectDependency(firstDependency),
    options
  )
  const payments = document.querySelector<HTMLButtonElement>('#payments')!
  payments.addEventListener(
    'click',
    () => {
      try {
        view.load(withPayments)
        data = withPayments
        container.setAttribute(
          'aria-label',
          'Gateway connects to Orders, which connects to Database and Payments'
        )
        status.textContent = 'Payments added.'
        if (document.activeElement === payments) inspect.focus()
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
