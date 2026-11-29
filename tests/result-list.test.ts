import { describe, expect, it, vi } from 'vitest'
import {
  attachGraphResultList,
  type GraphResultListState
} from '@graphspotlight/interactions'

class Children extends Array<Element> {
  item(index: number) {
    return this[index] ?? null
  }
}
class Element {
  children = new Children()
  parent: Element | null = null
  textContent = ''
  disabled = false
  tabIndex = 0
  type = ''
  className = ''
  dataset: Record<string, string> = {}
  attributes = new Map<string, string>()
  listeners = new Map<string, Set<() => void>>()
  constructor(readonly ownerDocument: Document) {}
  append(...children: Element[]) {
    for (const child of children) this.insertBefore(child, null)
  }
  insertBefore(child: Element, current: Element | null) {
    child.remove()
    child.parent = this
    this.children.splice(
      current ? this.children.indexOf(current) : this.children.length,
      0,
      child
    )
  }
  remove() {
    if (this.parent) {
      if (this.contains(this.ownerDocument.activeElement))
        this.ownerDocument.activeElement = null
      this.parent.children.splice(this.parent.children.indexOf(this), 1)
      this.parent = null
    }
  }
  contains(element: unknown): boolean {
    return (
      element === this || this.children.some((child) => child.contains(element))
    )
  }
  focus() {
    this.ownerDocument.activeElement = this
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value)
  }
  addEventListener(type: string, listener: () => void) {
    const listeners = this.listeners.get(type) ?? new Set()
    listeners.add(listener)
    this.listeners.set(type, listeners)
  }
  removeEventListener(type: string, listener: () => void) {
    this.listeners.get(type)?.delete(listener)
  }
  click() {
    if (!this.disabled)
      for (const listener of this.listeners.get('click') ?? []) listener()
  }
}
class Document {
  activeElement: Element | null = null
  createElement() {
    return new Element(this)
  }
}
const row = (id: string) => ({
  key: `node:${id}`,
  label: `<${id}>`,
  description: `Exact node ${id}`,
  target: { type: 'node' as const, nodeId: id },
  available: true,
  unavailableReason: null
})
const state = (ids = ['a', 'b']): GraphResultListState => ({
  status: 'ready',
  message: 'Computed over source graph.',
  rows: ids.map(row)
})
describe('native graph result list', () => {
  it('renders native exact-ID actions, preserves keyed focus on reorder, and explains unavailable results', () => {
    const document = new Document(),
      container = document.createElement(),
      activate = vi.fn()
    const handle = attachGraphResultList(container as unknown as HTMLElement, {
      onActivate: activate
    })
    handle.update(state())
    const root = container.children[0],
      list = root.children[1],
      first = list.children[0].children[0]
    expect(first.textContent).toBe('<a>')
    first.click()
    expect(activate).toHaveBeenCalledWith({ type: 'node', nodeId: 'a' })
    first.focus()
    handle.update(state(['b', 'a']))
    expect(list.children[1].children[0]).toBe(first)
    expect(document.activeElement).toBe(first)
    handle.update({
      status: 'filtered',
      message: 'Hidden result retained.',
      rows: [
        { ...row('a'), available: false, unavailableReason: 'Hidden by filter' }
      ]
    })
    expect(first.disabled).toBe(true)
    expect(document.activeElement).toBe(root)
    expect(list.children[0].children[1].textContent).toContain(
      'Hidden by filter'
    )
    handle.dispose()
    handle.dispose()
    expect(container.children).toHaveLength(0)
    first.click()
    expect(activate).toHaveBeenCalledTimes(1)
  })
  it('announces pending/errors separately and rejects duplicate keys before mutating rows', () => {
    const document = new Document(),
      container = document.createElement()
    const handle = attachGraphResultList(container as unknown as HTMLElement)
    handle.update({ status: 'pending', message: 'Computing…', rows: [] })
    const root = container.children[0],
      status = root.children[0]
    expect(root.attributes.get('aria-busy')).toBe('true')
    handle.update({
      status: 'error',
      message: 'Weight callback failed.',
      rows: []
    })
    expect(status.attributes.get('role')).toBe('alert')
    expect(status.textContent).toBe('Weight callback failed.')
    expect(() =>
      handle.update({ ...state(), rows: [row('a'), row('a')] })
    ).toThrow('unique')
    expect(root.children[1].children).toHaveLength(0)
    handle.dispose()
    handle.update(state())
    expect(container.children).toHaveLength(0)
  })
})
