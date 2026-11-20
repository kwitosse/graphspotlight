/// <reference types="vite/client" />
import { graph, withPayments } from '../../../shared/quick-start'
import { mountGraph } from './mount-graph'
import './style.css'

const output = document.querySelector<HTMLOutputElement>('#clicked')!
const show = (id: string | number) => {
  output.textContent = `Selected: ${id}`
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
    .querySelector('#orders')!
    .addEventListener('click', () => show('orders'), options)
  const payments = document.querySelector<HTMLButtonElement>('#payments')!
  payments.addEventListener(
    'click',
    () => {
      payments.disabled = true
      void view.load(withPayments).then(
        () => {
          output.textContent = 'Payments added. Select a service.'
        },
        (error: unknown) => {
          payments.disabled = false
          report(error)
        }
      )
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
