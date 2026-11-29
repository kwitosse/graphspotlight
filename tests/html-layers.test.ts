import { expect, it, vi } from 'vitest'
import { CanvasLayerRuntime } from '../packages/renderer/src/layers.js'
import {
  createViewport,
  DEFAULT_INTERACTION_RENDER_STATE,
  DEFAULT_RENDER_THEME,
  type RenderSnapshot
} from '@graphspotlight/renderer'

class Root extends EventTarget {
  style: Record<string, string> = {}
  parent: Host | null = null
  attributes = new Map<string, string>()
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value)
  }
  remove() {
    if (this.parent)
      this.parent.children.splice(this.parent.children.indexOf(this), 1)
    this.parent = null
  }
}
class Host {
  style = { position: '' }
  children: Root[] = []
  ownerDocument = {
    defaultView: {
      getComputedStyle: () => ({ position: this.style.position || 'static' })
    },
    createElement: () => new Root()
  }
  appendChild(root: Root) {
    this.children.push(root)
    root.parent = this
  }
}
const snapshot: RenderSnapshot = {
  viewport: createViewport({
    width: 300,
    height: 200,
    zoom: 2,
    center: { x: 10, y: 20 }
  }),
  nodes: [],
  edges: [],
  labels: [],
  theme: DEFAULT_RENDER_THEME,
  interaction: DEFAULT_INTERACTION_RENDER_STATE
}

it('isolates exclusive native mouse/touch and existing pointer/key phases without preventing browser defaults', () => {
  const host = new Host(),
    runtime = new CanvasLayerRuntime(vi.fn())
  runtime.mount(host as unknown as HTMLElement)
  const exclusive = runtime.add({
    id: 'form',
    type: 'html',
    input: 'exclusive',
    mount() {}
  })
  runtime.add({ id: 'decoration', type: 'html', mount() {} })
  runtime.drawHtml(snapshot)
  const owned = host.children[0],
    passthrough = host.children[1],
    phases = [
      'mousedown',
      'touchstart',
      'touchmove',
      'touchend',
      'pointerdown',
      'pointermove',
      'pointerup',
      'keydown',
      'keyup',
      'wheel',
      'click'
    ]
  for (const phase of phases) {
    const event = new Event(phase, { bubbles: true, cancelable: true }),
      stop = vi.spyOn(event, 'stopPropagation'),
      prevent = vi.spyOn(event, 'preventDefault')
    owned.dispatchEvent(event)
    expect(stop, phase).toHaveBeenCalledOnce()
    expect(prevent, phase).not.toHaveBeenCalled()
    expect(event.defaultPrevented, phase).toBe(false)
    const passive = new Event(phase, { bubbles: true, cancelable: true }),
      passiveStop = vi.spyOn(passive, 'stopPropagation')
    passthrough.dispatchEvent(passive)
    expect(passiveStop, phase).not.toHaveBeenCalled()
  }
  exclusive.disable()
  for (const phase of phases) {
    const event = new Event(phase, { bubbles: true, cancelable: true }),
      stop = vi.spyOn(event, 'stopPropagation')
    owned.dispatchEvent(event)
    expect(stop, phase).not.toHaveBeenCalled()
  }
  runtime.destroy()
})

it('rolls back a partial HTML mount and preserves externally changed host positioning', () => {
  const host = new Host()
  const runtime = new CanvasLayerRuntime(vi.fn())
  runtime.mount(host as unknown as HTMLElement)
  const cleanup = vi.fn()
  const failed = runtime.add({
    id: 'failed',
    type: 'html',
    mount(_root, scope) {
      scope.onCleanup(cleanup)
      throw new Error('partial mount')
    }
  })
  expect(() => runtime.drawHtml(snapshot)).toThrow('partial mount')
  expect(cleanup).toHaveBeenCalledOnce()
  expect(failed.enabled).toBe(false)
  expect(host.children).toHaveLength(0)
  expect(host.style.position).toBe('')
  runtime.add({
    id: 'world',
    type: 'html',
    coordinates: 'world',
    input: 'exclusive',
    mount() {}
  })
  runtime.add({ id: 'screen', type: 'html', mount() {} })
  runtime.drawHtml(snapshot)
  expect(host.children.map((root) => root.style.transform)).toEqual([
    'matrix(2,0,0,2,130,60)',
    'none'
  ])
  expect(host.children.map((root) => root.style.pointerEvents)).toEqual([
    'auto',
    'none'
  ])
  const event = new Event('wheel', { cancelable: true })
  host.children[0].dispatchEvent(event)
  expect(event.defaultPrevented).toBe(false)
  host.style.position = 'absolute'
  runtime.unmount()
  expect(host.children).toHaveLength(0)
  expect(host.style.position).toBe('absolute')
  runtime.destroy()
})

it('cleans sibling HTML layers after errors and restores owned styles', () => {
  const host = new Host()
  const runtime = new CanvasLayerRuntime(vi.fn())
  const cleanup = vi.fn()
  runtime.mount(host as unknown as HTMLElement)
  runtime.add({
    id: 'first',
    type: 'html',
    mount(_root, scope) {
      scope.onCleanup(() => {
        throw new Error('cleanup')
      })
    }
  })
  runtime.add({
    id: 'second',
    type: 'html',
    mount(_root, scope) {
      scope.onCleanup(cleanup)
    },
    dispose: cleanup
  })
  runtime.drawHtml(snapshot)
  expect(runtime.omittedLayerIds()).toEqual(['first', 'second'])
  expect(() => runtime.destroy()).toThrow('cleanup')
  expect(host.children).toHaveLength(0)
  expect(host.style.position).toBe('')
  expect(cleanup).toHaveBeenCalledTimes(2)
})
