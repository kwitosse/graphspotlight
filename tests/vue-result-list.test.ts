// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  createApp,
  h,
  nextTick,
  reactive,
  shallowReactive,
  type App
} from 'vue'
import {
  GraphResultList,
  type GraphResultListRow,
  type GraphResultListState
} from '@graphspotlight/vue'

const row = (id: string, available = true): GraphResultListRow => ({
  key: id,
  target: { type: 'node', nodeId: id },
  label: id.toUpperCase(),
  description: 'Service',
  available,
  unavailableReason: available ? null : 'Hidden by a filter'
})
const state = (...rows: GraphResultListRow[]): GraphResultListState => ({
  status: 'ready',
  message: `${rows.length} found`,
  rows
})

let app: App
let host: HTMLElement
let props: Record<string, unknown>

async function mount(initial: Record<string, unknown>) {
  props = shallowReactive(initial)
  app = createApp({ render: () => h(GraphResultList, { ...props } as never) })
  app.mount(host)
  await nextTick()
}
const buttons = () => [...host.querySelectorAll('button')]
const names = () => buttons().map(({ textContent }) => textContent)

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
})
afterEach(() => {
  app.unmount()
  host.remove()
})

it('shows the rows and emits the target of a pressed one', async () => {
  const activate = vi.fn()
  await mount({
    state: state(row('orders'), row('stock', false)),
    label: 'Services',
    class: 'results',
    onActivate: activate
  })
  expect(
    host.querySelector('.results section')?.getAttribute('aria-label')
  ).toBe('Services')
  expect(host.querySelector('[role="status"]')?.textContent).toBe('2 found')
  expect(names()).toEqual(['ORDERS', 'STOCK'])
  expect(host.textContent).toContain('Hidden by a filter')
  for (const button of buttons()) button.click()
  expect(activate.mock.calls).toEqual([[{ type: 'node', nodeId: 'orders' }]])
})

it('keeps the focus and calls the newest listener after an update', async () => {
  const [first, second] = [vi.fn(), vi.fn()]
  await mount({ state: state(row('orders'), row('stock')), onActivate: first })
  const stock = buttons()[1]!
  stock.focus()
  Object.assign(props, {
    state: state(row('stock'), row('web')),
    onActivate: second
  })
  await nextTick()
  expect(names()).toEqual(['STOCK', 'WEB'])
  expect(buttons()[0]).toBe(stock)
  expect(document.activeElement).toBe(stock)
  stock.click()
  expect(first).not.toHaveBeenCalled()
  expect(second).toHaveBeenCalledOnce()
})

it('follows changes inside a reactive state', async () => {
  const live = reactive({ ...state(), rows: [row('orders')] })
  await mount({ state: live })
  live.rows.push(row('stock'))
  live.message = 'One more'
  await nextTick()
  expect(names()).toEqual(['ORDERS', 'STOCK'])
  expect(host.querySelector('[role="status"]')?.textContent).toBe('One more')
})

it('disables the buttons without a listener and removes everything', async () => {
  await mount({ state: state(row('orders')) })
  expect(buttons()[0]!.disabled).toBe(true)
  props.onActivate = () => undefined
  props.label = 'Services'
  await nextTick()
  await nextTick()
  expect(host.querySelectorAll('section')).toHaveLength(1)
  expect(host.querySelector('section')?.getAttribute('aria-label')).toBe(
    'Services'
  )
  expect(buttons()[0]!.disabled).toBe(false)
  app.unmount()
  expect(host.innerHTML).toBe('')
})
