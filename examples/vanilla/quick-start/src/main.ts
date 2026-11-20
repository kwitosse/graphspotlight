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

const output = document.querySelector<HTMLOutputElement>('#clicked')!
const status = document.querySelector<HTMLOutputElement>('#updated')!
let data: RawGraph = graph
const show = (id: GraphId | undefined) => {
  output.value =
    id === undefined ? 'Select a dependency.' : dependencyText(data, id)
}
const report = (error: unknown) => {
  output.textContent = String(error)
}

try {
  const view = mountGraph(
    document.querySelector<HTMLElement>('#graph')!,
    graph,
    show
  )
  void view.ready.catch(report)
  const controls = new AbortController()
  const options = { signal: controls.signal }
  document
    .querySelector('#inspect')!
    .addEventListener(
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
        payments.disabled = true
        status.value = 'Payments added.'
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
