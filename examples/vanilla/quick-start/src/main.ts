/// <reference types="vite/client" />
import type { GraphId, RawGraph } from '@graphora/core'
import {
  dependencyText,
  firstDependency,
  graph,
  withPayments
} from '../../../shared/quick-start'
import { mountGraph } from './mount-graph'
import './style.css'

const container = document.querySelector<HTMLElement>('#graph')!
const output = document.querySelector<HTMLOutputElement>('#clicked')!
const status = document.querySelector<HTMLElement>('#updated-text')!
let data: RawGraph = graph
const show = (id: GraphId | undefined) => {
  output.value =
    id === undefined ? 'Select a dependency.' : dependencyText(data, id)
}
const report = (error: unknown) => {
  output.textContent = String(error)
}

try {
  const view = mountGraph(container, graph, show)
  void view.ready.catch(report)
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
