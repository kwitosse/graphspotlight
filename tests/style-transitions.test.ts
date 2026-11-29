import { describe, expect, it, vi } from 'vitest'
import { createGraphEngine } from '@graphspotlight/engine'
import { createViewport, type RenderSnapshot } from '@graphspotlight/renderer'
import { createSpatialScene } from '../packages/renderer/src/spatial-scene.js'
import { PresentationEnvironment } from '../packages/renderer/src/presentation-environment.js'
import {
  StyleTransitionRuntime,
  scopedStyleTransitionReport,
  type StyleTransitionOptions
} from '../packages/renderer/src/style-transitions.js'
import { parseOpaqueColor } from '../packages/renderer/src/opaque-color.js'

function harness(options: StyleTransitionOptions = {}) {
  let snapshot!: RenderSnapshot
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'a', position: { x: -50, y: 0 } },
        { id: 'b', position: { x: 50, y: 0 } }
      ],
      edges: [{ id: 'e', source: 'a', target: 'b', directed: true }]
    },
    viewport: createViewport({ width: 400, height: 300 }),
    theme: {
      node: { fill: '#ff0000', stroke: '#000000' },
      edge: { stroke: '#ff0000' }
    },
    interactionStyles: {
      selection: { node: { fill: '#00ff00' } },
      hover: { node: { fill: '#0000ff' } }
    },
    renderer: {
      mount() {},
      unmount() {},
      resize() {},
      pick: () => null,
      render(value) {
        snapshot = value
      }
    }
  })
  engine.render()
  const environment = new PresentationEnvironment(() =>
    runtime.environmentChanged()
  )
  const runtime = new StyleTransitionRuntime(
    { enabled: true, durationMs: 100, easing: 'linear', ...options },
    environment,
    vi.fn()
  )
  runtime.mount()
  const frame = (time?: number) => {
    const sample = runtime.prepare(
      snapshot,
      createSpatialScene(snapshot),
      undefined,
      undefined,
      time === undefined ? undefined : { timeMs: time }
    )
    runtime.publish(sample)
    return sample
  }
  frame(0)
  const fill = (value: string, all = false) => {
    engine.setStyleRules({
      nodes: [
        {
          id: 'paint',
          when: (node) => all || node.key === 'a',
          appearance: { node: { fill: value } }
        }
      ]
    })
    engine.render()
  }
  return {
    engine,
    runtime,
    environment,
    frame,
    fill,
    snapshot: () => snapshot,
    cleanup() {
      runtime.unmount()
      environment.unmount()
      engine.destroy()
    }
  }
}

describe('bounded native color transitions', () => {
  it.each([
    '#fff',
    '#ffffff',
    '#ffff',
    '#ffffffff',
    'white',
    'rgb(255 255 255)',
    'rgba(100%,100%,100%,1)',
    'rgb(255 255 255 / 100%)'
  ])('parses supported opaque color %s without a DOM', (value) => {
    const color = parseOpaqueColor(value)!
    expect(color.every((channel) => Math.abs(channel - 255) < 1e-10)).toBe(true)
  })
  it.each([
    'red',
    'currentColor',
    'var(--x)',
    '#fff0',
    '#ffffff80',
    'rgba(255,0,0,.5)',
    'rgb(255 0 0 1)',
    'rgb(100%,0,0)',
    'url(x)',
    'x'.repeat(129)
  ])('leaves unsupported paint %s canonical', (value) => {
    expect(parseOpaqueColor(value)).toBeNull()
    const test = harness()
    test.fill(value)
    const sample = test.frame(0)
    expect(sample.nodes.get('a')).toBeUndefined()
    expect(test.snapshot().nodes[0].style.fill).toBe(value)
    expect(sample.report.diagnostics).toHaveProperty('unsupported-color')
    expect(test.runtime.frame.needsFrame()).toBe(false)
    test.cleanup()
  })
  it('uses real midpoint paint, continuous retarget, exact target and one track', () => {
    const test = harness(),
      source = JSON.stringify(test.engine.snapshot())
    test.fill('#0000ff')
    const started = test.frame(0)
    expect(started.report.activeChannels).toBe(1)
    const middle = test.frame(50)
    expect(middle.nodes.get('a')!.fill).toBe('rgb(128 0 128)')
    expect(test.snapshot().nodes[0].style.fill).toBe('#0000ff')
    test.fill('#00ff00')
    const retarget = test.frame(50)
    expect(retarget.nodes.get('a')!.fill).toBe(middle.nodes.get('a')!.fill)
    expect(retarget.report.activeChannels).toBe(1)
    expect(test.frame(100).nodes.get('a')!.fill).toBe('rgb(64 128 64)')
    expect(test.frame(150).nodes.get('a')!.fill).toBe('#00ff00')
    expect(test.runtime.frame.needsFrame()).toBe(false)
    expect(JSON.stringify(test.engine.snapshot())).toBe(source)
    test.cleanup()
  })
  it('preserves resolved selection priority and does not restart an unchanged target', () => {
    const test = harness()
    test.engine.setInteractionState({ selectedNodeIds: ['a'] })
    test.engine.render()
    test.frame(0)
    expect(test.frame(50).report.paints[0].progress).toBe(0.5)
    test.engine.setInteractionState({
      selectedNodeIds: ['a'],
      hoveredNodeId: 'a'
    })
    test.engine.render()
    expect(test.snapshot().nodes[0].style.fill).toBe('#00ff00')
    expect(test.frame(50).report.paints[0].progress).toBe(0.5)
    expect(test.frame(100).nodes.get('a')!.fill).toBe('#00ff00')
    test.cleanup()
  })
  it('enforces budgets and retires uninspected owners without a delayed queue', () => {
    const test = harness({ maxItems: 1, maxChannels: 1 })
    test.fill('#0000ff', true)
    const sample = test.frame(0)
    expect(sample.report.activeItems).toBe(1)
    expect(sample.nodes.has('b')).toBe(false)
    expect(sample.report.diagnostics).toHaveProperty('track-budget')
    test.runtime.configure({ enabled: true, maxSnapshotItems: 1 })
    const bounded = test.frame(10)
    expect(bounded.report.inspectedItems).toBe(1)
    expect(bounded.report.diagnostics).toHaveProperty('snapshot-budget')
    expect(bounded.report.activeChannels).toBe(0)
    test.cleanup()
  })
  it('finishes rather than replaying colors after hidden/reduced motion, removal or a view reset', () => {
    const test = harness()
    test.fill('#0000ff')
    test.frame(0)
    test.frame(50)
    test.environment.hidden = true
    test.runtime.environmentChanged()
    expect(test.frame(60).nodes.size).toBe(0)
    expect(test.runtime.frame.needsFrame()).toBe(false)
    test.environment.hidden = false
    expect(test.frame(70).report.activeChannels).toBe(0)
    test.fill('#00ff00')
    test.frame(70)
    test.engine.setViewFilters([
      { id: 'all', kind: 'node-filter', predicate: () => true }
    ])
    test.engine.render()
    expect(test.frame(80).report.diagnostics).toHaveProperty('view-reset')
    expect(test.runtime.frame.needsFrame()).toBe(false)
    test.engine.store.removeNode('a')
    test.engine.render()
    expect(test.frame(90).report.activeChannels).toBe(0)
    test.engine.store.addNode({ id: 'a', position: { x: 0, y: 0 } })
    test.engine.render()
    expect(test.frame(100).report.activeChannels).toBe(0)
    test.cleanup()
  })
  it('does not create a hidden loop for a direct render without frame context', () => {
    const test = harness()
    test.fill('#0000ff')
    expect(test.frame().nodes.size).toBe(0)
    expect(test.runtime.frame.needsFrame()).toBe(false)
    test.cleanup()
  })
  it('captures immutable matching samples, scopes exports without progress, and only rejects actual missing paint', () => {
    const test = harness()
    test.fill('#0000ff')
    test.frame(0)
    const middle = test.frame(50)
    const report = test.runtime.getReport()
    expect(test.runtime.capture(test.snapshot())).toBe(middle)
    const scoped = scopedStyleTransitionReport(
      { ...test.snapshot(), nodes: [test.snapshot().nodes[1]], edges: [] },
      middle
    )
    expect(scoped.paints).toHaveLength(0)
    expect(test.runtime.getReport()).toBe(report)
    test.runtime.frame.onError(new Error('clock error before painting'))
    expect(test.runtime.capture(test.snapshot())!.nodes.get('a')!.fill).toBe(
      'rgb(128 0 128)'
    )
    test.runtime.invalidatePublishedPaint()
    expect(() => test.runtime.capture(test.snapshot())).toThrow(
      'successful live paint'
    )
    test.frame(60)
    expect(() => test.runtime.capture(test.snapshot())).not.toThrow()
    test.cleanup()
  })
  it('rejects options/accessors atomically without replacing the active capability', () => {
    const test = harness(),
      capability = test.runtime.frame
    let reads = 0
    const invalid = Object.defineProperty({}, 'enabled', {
      enumerable: true,
      get() {
        reads++
        return true
      }
    })
    expect(() => test.runtime.configure(invalid)).toThrow()
    expect(reads).toBe(0)
    expect(test.runtime.frame).toBe(capability)
    expect(() =>
      test.runtime.configure({ channels: ['node.fill', 'node.fill'] })
    ).toThrow()
    expect(() => test.runtime.configure({ durationMs: Infinity })).toThrow()
    test.cleanup()
  })
  it('excludes custom visuals when their geometry cache changes independently of the source snapshot', () => {
    const test = harness()
    const edgeColor = (stroke: string) => {
      test.engine.setStyleRules({
        edges: [
          { id: 'edge', when: () => true, appearance: { edge: { stroke } } }
        ]
      })
      test.engine.render()
    }
    edgeColor('#0000ff')
    test.frame(0)
    expect(test.frame(50).edges.get('e')!.stroke).toBe('rgb(128 0 128)')
    const snapshot = test.snapshot()
    const custom = test.runtime.prepare(
      snapshot,
      createSpatialScene(snapshot),
      undefined,
      new Map([['e', {}]]),
      { timeMs: 60 }
    )
    expect(custom.edges.size).toBe(0)
    expect(test.snapshot()).toBe(snapshot)
    test.cleanup()
  })
  it('retires tracks for rewired edges even when their source key is an empty string', () => {
    const test = harness()
    test.engine.store.addNode({ id: '', position: { x: 0, y: 60 } })
    test.engine.store.removeEdge('e')
    test.engine.store.addEdge({ id: 'e', source: '', target: 'b' })
    test.engine.render()
    test.frame(0)
    test.engine.setStyleRules({
      edges: [
        {
          id: 'color',
          when: () => true,
          appearance: { edge: { stroke: '#ffffff' } }
        }
      ]
    })
    test.engine.render()
    expect(test.frame(0).edges.has('e')).toBe(true)
    test.engine.store.removeEdge('e')
    test.engine.store.addEdge({ id: 'e', source: 'a', target: 'b' })
    test.engine.render()
    const reset = test.frame(50)
    expect(reset.edges.size).toBe(0)
    expect(reset.report.diagnostics).toHaveProperty('endpoint-reset')
    test.cleanup()
  })
})

describe('shared presentation environment ownership', () => {
  it('does not remove a reentrant replacement scope when the old host then throws', () => {
    const changed = vi.fn(),
      environment = new PresentationEnvironment(changed)
    const removeNew = vi.fn(),
      removeOld = vi.fn(),
      addNew = vi.fn()
    const replacement = {
      hidden: false,
      addEventListener: addNew,
      removeEventListener: removeNew
    } as unknown as Document
    const original = {
      hidden: false,
      removeEventListener: removeOld,
      addEventListener() {
        environment.unmount()
        environment.mount(replacement)
        throw new Error('old host failed')
      }
    } as unknown as Document
    environment.setEnabled(true)
    expect(() => environment.mount(original)).toThrow('old host failed')
    expect(removeOld).toHaveBeenCalledTimes(1)
    expect(addNew).toHaveBeenCalledTimes(1)
    expect(removeNew).not.toHaveBeenCalled()
    environment.unmount()
    expect(removeNew).toHaveBeenCalledTimes(1)
  })
  it('allocates no default listeners, shares enabled scope, and makes failed-to-remove callbacks inert', () => {
    let hidden = false
    const callbacks: (() => void)[] = [],
      cleanups: string[] = [],
      changed = vi.fn()
    const media = {
      matches: false,
      addEventListener: vi.fn((_event: string, callback: () => void) =>
        callbacks.push(callback)
      ),
      removeEventListener: vi.fn(() => {
        cleanups.push('media')
      })
    }
    const document = {
      get hidden() {
        return hidden
      },
      defaultView: { matchMedia: () => media },
      addEventListener: vi.fn((_event: string, callback: () => void) =>
        callbacks.push(callback)
      ),
      removeEventListener: vi.fn(() => {
        cleanups.push('document')
        throw new Error('remove failed')
      })
    } as unknown as Document
    const environment = new PresentationEnvironment(changed)
    environment.mount(document)
    expect(callbacks).toHaveLength(0)
    environment.setEnabled(true)
    expect(callbacks).toHaveLength(2)
    environment.setEnabled(true)
    expect(callbacks).toHaveLength(2)
    hidden = true
    callbacks[0]()
    expect(changed).toHaveBeenCalledTimes(1)
    expect(() => environment.unmount()).toThrow('cleanup failed')
    expect(cleanups).toEqual(['media', 'document'])
    hidden = false
    callbacks[0]()
    callbacks[1]()
    expect(changed).toHaveBeenCalledTimes(1)
  })
})
