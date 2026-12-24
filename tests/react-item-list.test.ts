// @vitest-environment happy-dom
import * as React from 'react'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { GraphRenderer } from '@graphspotlight/renderer'
import { Graph, type GraphProps, type GraphRef } from '@graphspotlight/react'

const graph = {
  nodes: [
    { id: 'gateway', label: 'Gateway', position: { x: 0, y: 0 } },
    { id: 'orders', label: 'Orders', position: { x: 50, y: 0 } }
  ],
  edges: [{ id: 'link', source: 'gateway', target: 'orders' }]
}
const rendererFactory = () =>
  ({
    mount: vi.fn(),
    unmount: vi.fn(),
    render: vi.fn(),
    resize: vi.fn(),
    pick: vi.fn(() => null),
    destroy: vi.fn()
  }) as unknown as GraphRenderer

let root: Root
let container: HTMLElement
const ref = React.createRef<GraphRef>()
const render = (props: Partial<GraphProps> = {}) =>
  act(async () =>
    root.render(
      React.createElement(
        React.StrictMode,
        null,
        React.createElement(Graph, { graph, rendererFactory, ref, ...props })
      )
    )
  )
const surface = () => container.firstElementChild as HTMLElement
const list = () => surface().querySelector<HTMLElement>('[role="listbox"]')
const press = (key: string, init: KeyboardEventInit = {}) =>
  act(async () => {
    list()!.dispatchEvent(
      new KeyboardEvent('keydown', {
        key,
        bubbles: true,
        cancelable: true,
        ...init
      })
    )
  })

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

it('is usable with the keyboard without any setup', async () => {
  const onSelectionChange = vi.fn()
  await render({ onSelectionChange })
  expect(surface().getAttribute('role')).toBe('group')
  expect(surface().tabIndex).toBe(-1)
  expect(surface().querySelectorAll('[role="listbox"]')).toHaveLength(1)
  list()!.focus()
  await press('ArrowDown')
  await press('Enter')
  expect(ref.current!.getSelection().selectedNodeIds).toEqual(['orders'])
  expect(onSelectionChange).toHaveBeenCalledOnce()
})

it('proposes a controlled selection without applying it', async () => {
  const onSelectionChange = vi.fn()
  await render({ onSelectionChange, selection: { selectedNodeIds: [] } })
  list()!.focus()
  await press('Enter')
  expect(onSelectionChange.mock.calls[0]![0].selectedNodeIds).toEqual([
    'gateway'
  ])
  expect(ref.current!.getSelection().selectedNodeIds).toEqual([])
})

it('requests a context menu for the focused item', async () => {
  const onContextMenu = vi.fn()
  await render({ onContextMenu })
  list()!.focus()
  await press('F10', { shiftKey: true })
  expect(onContextMenu.mock.calls[0]![0]).toMatchObject({
    type: 'node:context-menu',
    nodeId: 'gateway'
  })
})

it('keeps one list when the engine is recreated', async () => {
  await render()
  await render({ theme: { backgroundColor: '#000000' } })
  expect(surface().querySelectorAll('[role="listbox"]')).toHaveLength(1)
  list()!.focus()
  await press('Enter')
  expect(ref.current!.getSelection().selectedNodeIds).toEqual(['gateway'])
})

it('returns after a change of the interaction style mode', async () => {
  await render()
  await render({ interactionStyleMode: 'replace' })
  expect(surface().querySelectorAll('[role="listbox"]')).toHaveLength(1)
})

it('updates texts in place and turns off for apps with own access', async () => {
  await render()
  const before = list()
  await render({ itemList: { label: 'Dienste' } })
  expect(list()).toBe(before)
  expect(before!.getAttribute('aria-label')).toBe('Dienste')
  await render({ itemList: false })
  expect(list()).toBeNull()
  expect(surface().getAttribute('role')).toBe('img')
  expect(surface().tabIndex).toBe(-1)
  await render({ itemList: false, onContextMenu: vi.fn() })
  expect(surface().tabIndex).toBe(0)
  await render({ itemList: false, tabIndex: 0 })
  expect(surface().tabIndex).toBe(0)
  await render({ role: 'img' })
  expect(list()).toBeNull()
})
