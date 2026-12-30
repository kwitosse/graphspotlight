// @vitest-environment happy-dom
import '@angular/compiler'
import { createComponent, provideZonelessChangeDetection } from '@angular/core'
import { createApplication } from '@angular/platform-browser'
import { mount, unmount } from 'svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GraphResultListComponent } from '@graphspotlight/angular'
import type {
  ExplorationTarget,
  GraphResultListProps,
  GraphResultListRow,
  GraphResultListState
} from '@graphspotlight/svelte'

import SvelteResultList from './fixtures/SvelteResultList.svelte'

// Without the browser condition, `svelte` is its server build.
vi.mock(
  'svelte',
  () => import('../node_modules/svelte/src/index-client.js' as string)
)

type Inputs = Pick<GraphResultListProps, 'state' | 'label'>
type Activate = (target: ExplorationTarget) => void
type Mount = (
  inputs: Inputs,
  activate?: Activate
) => Promise<(inputs: Partial<Inputs>) => Promise<void>>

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

let host: HTMLElement
let stop: () => void
const settle = () => new Promise((resolve) => setTimeout(resolve, 20))
const buttons = () => [...host.querySelectorAll('button')]
const names = () => buttons().map(({ textContent }) => textContent)

const mountSvelte: Mount = async (initial, onactivate) => {
  const list = mount(SvelteResultList, {
    target: host,
    props: { initial: { ...initial, ...(onactivate && { onactivate }) } }
  }) as { update(inputs: Partial<GraphResultListProps>): void }
  stop = () => void unmount(list)
  await settle()
  return async (inputs) => {
    list.update(inputs)
    await settle()
  }
}

const mountAngular: Mount = async (initial, activate) => {
  const app = await createApplication({
    providers: [provideZonelessChangeDetection()]
  })
  const view = createComponent(GraphResultListComponent, {
    environmentInjector: app.injector,
    hostElement: host.appendChild(document.createElement('div'))
  })
  if (activate) view.instance.activate.subscribe(activate)
  const set = (inputs: Partial<Inputs>) => {
    for (const [name, value] of Object.entries(inputs))
      view.setInput(name, value)
  }
  set(initial)
  app.attachView(view.hostView)
  stop = () => app.destroy()
  await settle()
  return async (inputs) => {
    set(inputs)
    await settle()
  }
}

beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'))
})
afterEach(() => {
  stop()
  host.remove()
})

describe.each([
  ['Svelte', mountSvelte],
  ['Angular', mountAngular]
])('GraphResultList in %s', (_name, mountList) => {
  it('shows the rows and reports the target of a pressed one', async () => {
    const activate = vi.fn()
    await mountList(
      { state: state(row('orders'), row('stock', false)), label: 'Services' },
      activate
    )
    expect(host.querySelector('section')?.getAttribute('aria-label')).toBe(
      'Services'
    )
    expect(host.querySelector('[role="status"]')?.textContent).toBe('2 found')
    expect(names()).toEqual(['ORDERS', 'STOCK'])
    expect(host.textContent).toContain('Hidden by a filter')
    for (const button of buttons()) button.click()
    expect(activate.mock.calls).toEqual([[{ type: 'node', nodeId: 'orders' }]])
  })

  it('keeps the focus after an update', async () => {
    const update = await mountList(
      { state: state(row('orders'), row('stock')) },
      vi.fn()
    )
    const stock = buttons()[1]!
    stock.focus()
    await update({ state: state(row('stock'), row('web')) })
    expect(names()).toEqual(['STOCK', 'WEB'])
    expect(buttons()[0]).toBe(stock)
    expect(document.activeElement).toBe(stock)
  })

  it('disables the buttons without a listener and takes a new label', async () => {
    const update = await mountList({ state: state(row('orders')) })
    expect(buttons()[0]!.disabled).toBe(true)
    await update({ label: 'Services' })
    expect(host.querySelectorAll('section')).toHaveLength(1)
    expect(host.querySelector('section')?.getAttribute('aria-label')).toBe(
      'Services'
    )
    stop()
    stop = () => undefined
    expect(host.querySelector('section')).toBeNull()
  })
})
