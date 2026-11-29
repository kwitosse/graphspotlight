import { describe, expect, it, vi } from 'vitest'
import { createGraphStore } from '@graphspotlight/core'
import {
  createGraphEngine,
  groupViewNodeId,
  type GraphAnimationScheduler,
  type GraphEngineRenderer,
  type GraphEngineLifecycleEvent
} from '@graphspotlight/engine'
import {
  createForceLayout,
  createForceSimulation,
  type SimulationSource,
  type SimulationFrame,
  type SimulationSession
} from '@graphspotlight/layouts'
import { createGraphInputController } from '@graphspotlight/interactions'
import {
  createViewport,
  screenToWorld,
  worldToScreen,
  type RenderSnapshot
} from '@graphspotlight/renderer'

const graph = {
  nodes: [
    { id: 'a', position: { x: 0, y: 0 } },
    { id: 'b', position: { x: 120, y: 0 } }
  ],
  edges: [{ id: 'ab', source: 'a', target: 'b' }]
}
const flush = async () => {
  for (let n = 0; n < 8; n++) await Promise.resolve()
}
function clock() {
  let now = 0,
    next = 0
  const callbacks = new Map<number, (time: number) => void>()
  const scheduler: GraphAnimationScheduler = {
    now: () => now,
    requestFrame(callback) {
      const id = ++next
      callbacks.set(id, callback)
      return id
    },
    cancelFrame(id) {
      callbacks.delete(id as number)
    }
  }
  return {
    scheduler,
    pending: () => callbacks.size,
    async frame(ms = 40) {
      now += ms
      const batch = [...callbacks.values()]
      callbacks.clear()
      batch.forEach((callback) => callback(now))
      await flush()
    }
  }
}
function source(options: { delayed?: boolean; settledAt?: number } = {}) {
  const dispose = vi.fn(),
    requests: unknown[] = []
  let reply: (() => void) | null = null
  let signal: AbortSignal | undefined
  const model: SimulationSource = {
    name: 'test',
    createSession(input, context) {
      signal = context.signal
      let tick = 0,
        sequence = 0
      const frame = (pins = context.fixedNodes): SimulationFrame => ({
        sequence,
        tick,
        alpha: 1 / (tick + 1),
        settled: tick >= (options.settledAt ?? 100),
        bounds: null,
        positions: input.nodes.map((node) => ({
          id: node.id,
          key: node.key,
          position: pins.find((pin) => pin.key === node.key)?.position ?? {
            x: (node.position?.x ?? 0) + tick * 10,
            y: node.position?.y ?? 0
          }
        }))
      })
      return {
        initialFrame: frame(),
        dispose,
        step(request) {
          requests.push(request)
          const complete = () => {
            sequence = request.sequence
            tick += request.ticks
            return frame(request.pins)
          }
          if (!options.delayed) return complete()
          return new Promise<SimulationFrame>((resolve) => {
            reply = () => resolve(complete())
          })
        }
      }
    }
  }
  return {
    model,
    dispose,
    requests,
    reply() {
      reply?.()
      reply = null
    },
    signal: () => signal
  }
}
function setup(model = source(), extra = {}) {
  const time = clock(),
    events: GraphEngineLifecycleEvent[] = []
  const engine = createGraphEngine({ graph, ...extra })
  engine.onAnyLifecycle((event) => events.push(event))
  const handle = engine.startSimulation(model.model, {
    preview: false,
    scheduler: time.scheduler
  })
  return { engine, handle, time, events, model }
}
function fakeRenderer() {
  let painted: RenderSnapshot | undefined
  const renderer: GraphEngineRenderer = {
    mount() {},
    unmount() {},
    resize() {},
    render(snapshot) {
      painted = snapshot
    },
    pick(point, snapshot = painted) {
      if (!snapshot) return null
      const worldPoint = screenToWorld(snapshot.viewport, point)
      const node = snapshot.nodes.find(
        (node) =>
          Math.hypot(
            node.position.x - worldPoint.x,
            node.position.y - worldPoint.y
          ) <= node.radius
      )
      return node
        ? {
            type: 'node',
            nodeId: node.id,
            node,
            worldPoint,
            screenPoint: point
          }
        : { type: 'miss', worldPoint, screenPoint: point }
    }
  }
  return { renderer, painted: () => painted! }
}

describe('explicit simulation transaction', () => {
  it('starts even when the first browser frame timestamp precedes its start time', async () => {
    const frameClock = clock()
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000)
    vi.stubGlobal('requestAnimationFrame', frameClock.scheduler.requestFrame)
    vi.stubGlobal('cancelAnimationFrame', frameClock.scheduler.cancelFrame)
    const engine = createGraphEngine({ graph })
    try {
      const simulation = engine.startSimulation(source().model, {
        preview: false
      })
      await flush()
      now.mockReturnValue(1040)
      await frameClock.frame()
      now.mockReturnValue(1080)
      await frameClock.frame()
      expect(simulation.getStatus()).toBe('running')
      expect(simulation.getProgress()?.tick).toBeGreaterThan(0)
    } finally {
      engine.destroy()
      now.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it('keeps group movement transactional and commits once while retaining fixed members', async () => {
    const render = fakeRenderer(),
      time = clock(),
      model = source(),
      engine = createGraphEngine({
        graph,
        renderer: render.renderer,
        resizeObserverFactory: null
      })
    engine.mount({ clientWidth: 600, clientHeight: 400 } as HTMLElement)
    const handle = engine.startSimulation(model.model, {
      scheduler: time.scheduler,
      fixedNodeIds: ['b']
    })
    await flush()
    await time.frame()
    engine.setInteractionState({ selectedNodeIds: ['a', 'b'] })
    const start = engine.startNodeDragGroup({
      anchorId: 'a',
      selectedNodeIds: ['a', 'b']
    })
    if (!start.ok) throw new Error(start.reason)
    expect(start.session.getState().members.map((node) => node.key)).toEqual([
      'a'
    ])
    expect(start.session.getState().skipped.fixed).toBe(1)
    const version = engine.snapshot().version,
      changes = vi.fn()
    engine.store.on('graph:changed', changes)
    expect(start.session.move({ x: 30, y: 20 }).published).toBe(true)
    expect(start.session.move({ x: 40, y: 30 }).published).toBe(true)
    expect(changes).not.toHaveBeenCalled()
    handle.stop()
    expect(await handle.finished).toMatchObject({
      committed: true,
      appliedVersion: version + 1
    })
    expect(changes).toHaveBeenCalledTimes(1)
    expect(engine.snapshot().nodes[1].position).toEqual({ x: 120, y: 0 })
    expect(start.session.isCurrent()).toBe(false)
    engine.destroy()
  })
  it('publishes one group preview, pins every member together and ignores stale inflight positions', async () => {
    const render = fakeRenderer(),
      model = source({ delayed: true }),
      time = clock(),
      engine = createGraphEngine({
        graph,
        renderer: render.renderer,
        resizeObserverFactory: null
      })
    engine.mount({ clientWidth: 600, clientHeight: 400 } as HTMLElement)
    const handle = engine.startSimulation(model.model, {
      scheduler: time.scheduler
    })
    await flush()
    engine.setInteractionState({ selectedNodeIds: ['a', 'b'] })
    await time.frame()
    expect(model.requests).toHaveLength(1)
    const started = engine.startNodeDragGroup({
      anchorId: 'a',
      selectedNodeIds: ['a', 'b']
    })
    if (!started.ok) throw new Error(started.reason)
    const version = engine.snapshot().version
    const result = started.session.move({ x: 30, y: 15 })
    expect(result).toMatchObject({ published: true, current: true })
    engine.render()
    expect(render.painted().nodes.map((node) => node.position)).toEqual([
      { x: 30, y: 15 },
      { x: 150, y: 15 }
    ])
    expect(engine.snapshot().version).toBe(version)
    model.reply()
    await flush()
    await time.frame()
    engine.render()
    expect(render.painted().nodes.map((node) => node.position)).toEqual([
      { x: 30, y: 15 },
      { x: 150, y: 15 }
    ])
    expect(model.requests.at(-1)).toMatchObject({
      pins: [
        { key: 'a', position: { x: 30, y: 15 } },
        { key: 'b', position: { x: 150, y: 15 } }
      ]
    })
    started.session.end('completed')
    model.reply()
    await flush()
    await time.frame()
    expect(model.requests.at(-1)).toMatchObject({ pins: [] })
    handle.cancel()
    engine.destroy()
  })
  it.each(['fixedNodeIds', 'controlledNodeIds'] as const)(
    'normalizes %s configuration aliases and retains canonical pins',
    async (field) => {
      const engine = createGraphEngine({
          graph: {
            nodes: [
              { id: 0, position: { x: 0, y: 0 } },
              { id: '', position: { x: 120, y: 0 } },
              { id: 'movable', position: { x: 240, y: 0 } }
            ]
          }
        }),
        time = clock(),
        model = source()
      const version = engine.snapshot().version,
        handle = engine.startSimulation(model.model, {
          preview: false,
          scheduler: time.scheduler,
          [field]: ['0', 0, '']
        })
      await flush()
      await time.frame()
      expect(engine.canDragNode('0')).toBe(false)
      expect(engine.canDragNode(0)).toBe(false)
      expect(engine.canDragNode('')).toBe(false)
      engine.updateNodePosition('0', { x: 999, y: 999 })
      engine.updateNodePosition('', { x: 999, y: 999 })
      engine.updateNodePosition('movable', { x: 300, y: 50 })
      expect(model.requests[0]).toMatchObject({
        pins: [
          { id: 0, key: '0' },
          { id: '', key: '' }
        ]
      })
      expect(engine.snapshot().version).toBe(version)
      handle.stop()
      expect(await handle.finished).toMatchObject({ committed: true })
      expect(
        engine.snapshot().nodes.map((node) => [node.id, node.position])
      ).toEqual([
        [0, { x: 0, y: 0 }],
        ['', { x: 120, y: 0 }],
        ['movable', { x: 300, y: 50 }]
      ])
      engine.destroy()
    }
  )
  it.each(['fixedNodeIds', 'controlledNodeIds'] as const)(
    'rejects invalid %s IDs without object coercion or session allocation',
    (field) => {
      const engine = createGraphEngine({ graph }),
        model = source(),
        toString = vi.fn(() => 'a')
      const create = vi.spyOn(model.model, 'createSession')
      for (const id of [
        NaN,
        Infinity,
        -Infinity,
        null,
        undefined,
        { toString }
      ])
        expect(() =>
          engine.startSimulation(model.model, {
            preview: false,
            [field]: [id as never]
          })
        ).toThrow(/pin IDs/)
      expect(toString).not.toHaveBeenCalled()
      expect(create).not.toHaveBeenCalled()
      engine.destroy()
    }
  )
  it('normalizes numeric aliases for drag and pins while retaining canonical IDs and empty keys', async () => {
    const time = clock(),
      output = fakeRenderer(),
      engine = createGraphEngine({
        graph: {
          nodes: [
            { id: 1, position: { x: 0, y: 0 } },
            { id: 0, position: { x: 120, y: 0 } },
            { id: '', position: { x: 240, y: 0 } }
          ]
        },
        renderer: output.renderer,
        resizeObserverFactory: null,
        renderScheduler: { schedule: () => 1, cancel() {} }
      })
    engine.updateNodeMeasurements([{ id: '', width: 100, height: 40 }])
    engine.setLayoutGeometry(engine.createLayoutGeometry({ padding: 2 }))
    expect(
      engine.getLayoutGeometry()?.nodes.find((node) => node.id === '')
    ).toMatchObject({ key: '', size: { width: 100, height: 40 } })
    engine.mount({ clientWidth: 600, clientHeight: 400 } as HTMLElement)
    const version = engine.snapshot().version,
      handle = engine.startSimulation(source().model, {
        scheduler: time.scheduler,
        fixedNodeIds: [0]
      })
    await flush()
    await time.frame()
    expect(engine.canDragNode('1')).toBe(true)
    expect(engine.canDragNode('0')).toBe(false)
    expect(engine.canDragNode('')).toBe(true)
    expect(engine.canDragNode(Number.NaN)).toBe(false)
    engine.updateNodePosition('1', { x: 42, y: 23 })
    engine.updateNodePosition('0', { x: 999, y: 999 })
    engine.updateNodePosition('', { x: 4, y: 5 })
    expect(engine.snapshot().version).toBe(version)
    expect(engine.snapshot().nodes[0].position).toEqual({ x: 0, y: 0 })
    expect(output.painted().nodes.map((node) => node.id)).toEqual([1, 0, ''])
    expect(output.painted().nodes[0].position).toEqual({ x: 42, y: 23 })
    expect(output.painted().nodes[1].position).toEqual({ x: 120, y: 0 })
    handle.stop()
    expect(await handle.finished).toMatchObject({
      committed: true,
      appliedVersion: version + 1
    })
    expect(
      engine.snapshot().nodes.map((node) => [node.id, node.position])
    ).toEqual([
      [1, { x: 42, y: 23 }],
      [0, { x: 120, y: 0 }],
      ['', { x: 4, y: 5 }]
    ])
    engine.destroy()
  })
  it('publishes bounded progress without source versions, then commits only the last published frame once', async () => {
    const { engine, handle, time, model, events } = setup()
    const version = engine.snapshot().version
    await flush()
    await time.frame()
    await time.frame()
    expect(handle.getProgress()?.tick).toBe(1)
    expect(engine.snapshot().version).toBe(version)
    expect(model.requests).toHaveLength(2)
    handle.stop()
    expect(await handle.finished).toMatchObject({
      status: 'stopped',
      committed: true,
      tick: 1,
      appliedVersion: version + 1
    })
    expect(engine.snapshot().nodes[0].position).toEqual({ x: 10, y: 0 })
    expect(model.dispose).toHaveBeenCalledTimes(1)
    expect(model.signal()?.aborted).toBe(true)
    expect(time.pending()).toBe(0)
    expect(
      events.filter((event) => event.type === 'simulation:started')
    ).toHaveLength(1)
    expect(
      events.filter((event) => event.type === 'simulation:terminal')
    ).toHaveLength(1)
    engine.destroy()
  })
  it.each(['stop', 'cancel'] as const)(
    'does not phantom commit before its first complete publication: %s',
    async (operation) => {
      const { engine, handle, time, model } = setup()
      const version = engine.snapshot().version
      handle.pause()
      await flush()
      handle[operation]()
      expect(await handle.finished).toMatchObject({ committed: false, tick: 0 })
      expect(engine.snapshot().version).toBe(version)
      expect(model.dispose).toHaveBeenCalledTimes(1)
      expect(time.pending()).toBe(0)
      engine.destroy()
    }
  )
  it('retains one private in-flight frame while paused; manual step publishes it and resume continues', async () => {
    const { engine, handle, time, model } = setup(source({ delayed: true }))
    await flush()
    await time.frame()
    handle.pause()
    model.reply()
    await flush()
    expect(handle.getProgress()?.tick).toBe(0)
    expect(model.requests).toHaveLength(1)
    expect(time.pending()).toBe(0)
    await handle.step()
    expect(handle.getProgress()?.tick).toBe(1)
    expect(handle.getStatus()).toBe('paused')
    handle.reheat(0.7)
    handle.resume()
    await time.frame()
    expect(model.requests).toHaveLength(2)
    handle.cancel()
    model.reply()
    await flush()
    expect(engine.snapshot().nodes[0].position).toEqual({ x: 0, y: 0 })
    expect(await handle.finished).toMatchObject({
      status: 'cancelled',
      committed: false
    })
    engine.destroy()
  })
  it('admits no automatic step after a progress observer pauses the session', async () => {
    const { engine, handle, time, model } = setup()
    try {
      await flush()
      await time.frame()
      expect(model.requests).toHaveLength(1)

      const unsubscribe = engine.onLifecycle('simulation:progress', () =>
        handle.pause()
      )
      await time.frame()
      expect(handle.getProgress()?.sequence).toBe(1)
      expect(handle.getStatus()).toBe('paused')
      expect(time.pending()).toBe(0)
      expect(model.requests).toHaveLength(1)

      await time.frame(5000)
      expect(handle.getProgress()?.sequence).toBe(1)
      expect(model.requests).toHaveLength(1)
      expect(time.pending()).toBe(0)

      unsubscribe()
      handle.resume()
      expect(time.pending()).toBe(1)
      await time.frame()
      expect(model.requests).toHaveLength(2)
      expect(model.requests[1]).toMatchObject({ sequence: 2, ticks: 1 })
      expect(time.pending()).toBe(1)
    } finally {
      engine.destroy()
    }
    expect(time.pending()).toBe(0)
    expect(model.dispose).toHaveBeenCalledTimes(1)
  })
  it('bounds publication frequency and total ticks, with no catchup queue', async () => {
    const model = source(),
      engine = createGraphEngine({ graph }),
      time = clock()
    const handle = engine.startSimulation(model.model, {
      preview: false,
      scheduler: time.scheduler,
      maxTicks: 3,
      ticksPerFrame: 2
    })
    await flush()
    await time.frame(1)
    await time.frame(1)
    await time.frame(1)
    expect(model.requests).toHaveLength(1)
    await time.frame(10000)
    await time.frame(40)
    expect(await handle.finished).toMatchObject({
      reason: 'tick-budget',
      tick: 3,
      committed: true
    })
    expect(model.requests).toHaveLength(2)
    engine.destroy()
  })
  it('settles once and handles empty graphs without committing', async () => {
    const full = setup(source({ settledAt: 1 }))
    await flush()
    await full.time.frame()
    await full.time.frame()
    expect(await full.handle.finished).toMatchObject({
      status: 'stabilized',
      committed: true
    })
    full.engine.destroy()
    const time = clock(),
      engine = createGraphEngine(),
      handle = engine.startSimulation(createForceSimulation(), {
        preview: false,
        scheduler: time.scheduler
      })
    await flush()
    await time.frame()
    expect(await handle.finished).toMatchObject({
      status: 'stabilized',
      committed: false
    })
    engine.destroy()
  })
  it.each(['source', 'geometry', 'groups', 'unmount', 'destroy'] as const)(
    'discards late replies after %s invalidation',
    async (kind) => {
      const { engine, handle, time, model, events } = setup(
        source({ delayed: true })
      )
      await flush()
      await time.frame()
      if (kind === 'source')
        engine.store.updateNodePosition('a', { x: 999, y: 9 })
      else if (kind === 'geometry')
        engine.setLayoutGeometry(engine.createLayoutGeometry({ padding: 2 }))
      else if (kind === 'groups')
        engine.setViewGroups({ groups: [{ id: 'g', nodeIds: ['a'] }] })
      else engine[kind]()
      model.reply()
      await flush()
      expect(await handle.finished).toMatchObject({
        status: 'cancelled',
        committed: false
      })
      expect(model.dispose).toHaveBeenCalledTimes(1)
      expect(time.pending()).toBe(0)
      if (kind === 'source')
        expect(engine.snapshot().nodes[0].position).toEqual({ x: 999, y: 9 })
      if (kind === 'destroy')
        expect(events.at(-1)?.type).toBe('engine:destroyed')
      else engine.destroy()
    }
  )
  it('cleans late initialization and signals cancellation immediately', async () => {
    let resolve!: (session: SimulationSession) => void
    let abort: AbortSignal | undefined
    const dispose = vi.fn(),
      engine = createGraphEngine({ graph })
    const handle = engine.startSimulation(
      {
        name: 'late',
        createSession(_, context) {
          abort = context.signal
          return new Promise((done) => {
            resolve = done
          })
        }
      },
      { preview: false }
    )
    await flush()
    handle.cancel()
    expect(abort?.aborted).toBe(true)
    resolve({
      initialFrame: {} as SimulationFrame,
      step() {
        throw new Error('unexpected')
      },
      dispose
    })
    await flush()
    expect(dispose).toHaveBeenCalledTimes(1)
    expect(await handle.finished).toMatchObject({ committed: false })
    engine.destroy()
  })
  it.each(['init', 'step', 'clock', 'dispose'] as const)(
    'settles failures and releases ownership: %s',
    async (kind) => {
      const engine = createGraphEngine({ graph }),
        time = clock(),
        model = source()
      const createSession = model.model.createSession.bind(model.model)
      if (kind === 'init')
        model.model.createSession = () => {
          throw new Error('init')
        }
      if (kind === 'step')
        model.model.createSession = (input, context) => {
          const session = createSession(input, context) as SimulationSession
          return {
            ...session,
            step() {
              throw new Error('step')
            }
          }
        }
      if (kind === 'dispose')
        model.dispose.mockImplementation(() => {
          throw new Error('dispose')
        })
      if (kind === 'clock')
        time.scheduler.requestFrame = () => {
          throw new Error('clock')
        }
      const handle = engine.startSimulation(model.model, {
        preview: false,
        scheduler: time.scheduler
      })
      await flush()
      await time.frame()
      if (kind === 'dispose') handle.stop()
      expect(await handle.finished).toMatchObject({ status: 'error' })
      expect(time.pending()).toBe(0)
      engine.destroy()
    }
  )
  it('reports publication honestly when a source observer throws after commit', async () => {
    const { engine, handle, time, model } = setup()
    const version = engine.snapshot().version
    engine.store.on('node:positions-updated', () => {
      throw new Error('observer')
    })
    await flush()
    await time.frame()
    await time.frame()
    handle.stop()
    expect(await handle.finished).toMatchObject({
      status: 'error',
      committed: true,
      appliedVersion: version + 1
    })
    expect(engine.viewSnapshot().nodes[0].position?.x).toBe(10)
    expect(model.dispose).toHaveBeenCalledTimes(1)
    engine.destroy()
  })
  it('does not swallow reentrant foreign writes, and never rolls them back', async () => {
    const { engine, handle, time, events } = setup()
    const version = engine.snapshot().version
    let reentered = false
    engine.store.on('node:positions-updated', () => {
      if (!reentered) {
        reentered = true
        engine.store.updateNodePosition('a', { x: 777, y: 8 })
      }
    })
    await flush()
    await time.frame()
    await time.frame()
    handle.stop()
    expect(await handle.finished).toMatchObject({
      status: 'cancelled',
      reason: 'source-changed',
      committed: true,
      appliedVersion: version + 1
    })
    expect(engine.snapshot().nodes[0].position).toEqual({ x: 777, y: 8 })
    expect(
      events.filter((event) => event.type === 'simulation:terminal')
    ).toHaveLength(1)
    engine.destroy()
  })
  it('emits terminal before a reentrant destroy during source publication', async () => {
    const { engine, handle, time, events } = setup()
    engine.store.on('node:positions-updated', () => engine.destroy())
    await flush()
    await time.frame()
    await time.frame()
    handle.stop()
    expect(await handle.finished).toMatchObject({
      reason: 'destroyed',
      committed: true
    })
    expect(events.at(-1)?.type).toBe('engine:destroyed')
    expect(
      events.filter((event) => event.type === 'simulation:terminal')
    ).toHaveLength(1)
  })
  it('requires explicit headless mode and validates option budgets', () => {
    const engine = createGraphEngine({ graph })
    expect(() => engine.startSimulation(source().model)).toThrow(/mounted/)
    expect(() =>
      engine.startSimulation(source().model, {
        preview: false,
        ticksPerFrame: 257
      })
    ).toThrow(/ticks/)
    engine.destroy()
  })
  it('disposes an allocated session even when its step method is malformed', async () => {
    const engine = createGraphEngine({ graph }),
      dispose = vi.fn()
    const handle = engine.startSimulation(
      {
        name: 'invalid-session',
        createSession() {
          return {
            dispose,
            initialFrame: {},
            step: undefined
          } as unknown as SimulationSession
        }
      },
      { preview: false }
    )
    expect(await handle.finished).toMatchObject({
      status: 'error',
      committed: false
    })
    expect(dispose).toHaveBeenCalledTimes(1)
    engine.destroy()
  })
  it('finishes started fanout before allocation and preserves a newer reentrant owner', async () => {
    const engine = createGraphEngine({ graph }),
      time = clock(),
      older = source(),
      newer = source()
    older.model = { ...older.model, name: 'older' }
    newer.model = { ...newer.model, name: 'newer' }
    const oldCreate = vi.spyOn(older.model, 'createSession'),
      newCreate = vi.spyOn(newer.model, 'createSession')
    const seen: string[] = []
    let replacement: ReturnType<typeof engine.startSimulation> | null = null
    engine.onLifecycle('simulation:started', (event) => {
      seen.push(event.simulationName)
      if (event.simulationName === 'older')
        replacement = engine.startSimulation(newer.model, {
          preview: false,
          scheduler: time.scheduler
        })
      expect(newCreate).not.toHaveBeenCalled()
    })
    const handle = engine.startSimulation(older.model, {
      preview: false,
      scheduler: time.scheduler
    })
    expect(await handle.finished).toMatchObject({
      status: 'cancelled',
      reason: 'superseded'
    })
    await flush()
    expect(seen).toEqual(['older', 'newer'])
    expect(oldCreate).not.toHaveBeenCalled()
    expect(newCreate).toHaveBeenCalledTimes(1)
    expect(replacement).not.toBeNull()
    engine.destroy()
    expect(time.pending()).toBe(0)
  })
  it('keeps camera and appearance-only selection live but cancels effective interaction geometry', async () => {
    const { engine, handle, time } = setup(source(), {
      interactionStyles: { hover: { node: { radius: 40 } } }
    })
    await flush()
    await time.frame()
    engine.setViewport({
      ...engine.getViewport(),
      center: { x: 40, y: 50 },
      zoom: 1.7
    })
    engine.resize({ width: 500, height: 300 })
    engine.setInteractionState({ selectedNodeIds: ['a'] })
    expect(handle.getStatus()).toBe('running')
    engine.setInteractionState({ hoveredNodeId: 'a' })
    expect(await handle.finished).toMatchObject({
      reason: 'interaction-geometry-changed',
      committed: false
    })
    expect(engine.getViewport()).toMatchObject({
      center: { x: 40, y: 50 },
      zoom: 1.7,
      width: 500,
      height: 300
    })
    engine.destroy()
  })
  it('commits synthetic centers without rewriting their source members', async () => {
    const engine = createGraphEngine({
        graph,
        viewGroups: {
          groups: [{ id: 'g', nodeIds: ['a', 'b'] }],
          collapsedGroupIds: ['g']
        }
      }),
      time = clock()
    const canonical = engine.snapshot(),
      handle = engine.startSimulation(source().model, {
        preview: false,
        scheduler: time.scheduler
      })
    await flush()
    await time.frame()
    await time.frame()
    handle.stop()
    expect(await handle.finished).toMatchObject({
      committed: true,
      appliedVersion: canonical.version
    })
    expect(engine.snapshot()).toEqual(canonical)
    expect(
      engine
        .viewSnapshot()
        .nodes.find((node) => node.id === groupViewNodeId('g'))?.position?.x
    ).toBe(70)
    engine.destroy()
  })
  it('omits hard/controlled nodes from the final patch and validates missing positions', async () => {
    const engine = createGraphEngine({ graph }),
      time = clock(),
      ids: unknown[] = []
    engine.store.on('node:positions-updated', (event) =>
      ids.push(event.nodeIds)
    )
    const handle = engine.startSimulation(source().model, {
      preview: false,
      scheduler: time.scheduler,
      fixedNodeIds: ['b']
    })
    await flush()
    await time.frame()
    await time.frame()
    handle.stop()
    expect(await handle.finished).toMatchObject({ committed: true })
    expect(ids).toEqual([['a']])
    expect(engine.snapshot().nodes[1].position).toEqual({ x: 120, y: 0 })
    engine.destroy()
    const unpositioned = createGraphEngine({ graph: { nodes: [{ id: 'a' }] } })
    expect(() =>
      unpositioned.startSimulation(source().model, {
        preview: false,
        controlledNodeIds: ['a']
      })
    ).toThrow(/canonical/)
    unpositioned.destroy()
  })
  it('cancels before painting when a render observer stops the first speculative frame', async () => {
    const drawing = fakeRenderer(),
      time = clock(),
      engine = createGraphEngine({
        graph,
        renderer: drawing.renderer,
        resizeObserverFactory: null,
        renderScheduler: { schedule: () => 1, cancel() {} }
      })
    engine.mount({ clientWidth: 600, clientHeight: 400 } as HTMLElement)
    engine.render()
    const before = drawing.painted(),
      handle = engine.startSimulation(source().model, {
        scheduler: time.scheduler
      })
    const unsubscribe = engine.onLifecycle('render:before', () => handle.stop())
    await flush()
    await time.frame()
    expect(await handle.finished).toMatchObject({ committed: false })
    expect(drawing.painted()).toBe(before)
    unsubscribe()
    engine.destroy()
  })
  it('releases motion on pause and reacquires only after an actual moving resumed frame', async () => {
    const drawing = fakeRenderer(),
      time = clock(),
      engine = createGraphEngine({
        graph,
        renderer: drawing.renderer,
        resizeObserverFactory: null,
        renderScheduler: { schedule: () => 1, cancel() {} }
      })
    engine.mount({ clientWidth: 600, clientHeight: 400 } as HTMLElement)
    const handle = engine.startSimulation(source().model, {
      scheduler: time.scheduler
    })
    await flush()
    await time.frame()
    expect(drawing.painted().displayDetail?.moving).toBe(false)
    await time.frame()
    expect(drawing.painted().displayDetail?.moving).toBe(true)
    handle.pause()
    engine.render()
    expect(drawing.painted().displayDetail?.moving).toBe(false)
    handle.resume()
    engine.render()
    expect(drawing.painted().displayDetail?.moving).toBe(false)
    await time.frame()
    expect(drawing.painted().displayDetail?.moving).toBe(true)
    handle.cancel()
    engine.destroy()
  })
  it('does not leak a motion owner when an acquisition observer supersedes the session', async () => {
    const drawing = fakeRenderer(),
      time = clock(),
      engine = createGraphEngine({
        graph,
        renderer: drawing.renderer,
        resizeObserverFactory: null,
        renderScheduler: { schedule: () => 1, cancel() {} }
      })
    engine.mount({ clientWidth: 600, clientHeight: 400 } as HTMLElement)
    const handle = engine.startSimulation(source().model, {
      scheduler: time.scheduler
    })
    await flush()
    await time.frame()
    engine.onLifecycle('render:scheduled', () => handle.cancel())
    await time.frame()
    engine.render()
    expect(await handle.finished).toMatchObject({ committed: false })
    expect(drawing.painted().displayDetail?.moving).toBe(false)
    engine.destroy()
  })
  it('terminates malformed full frames and asynchronous transport failure while paused', async () => {
    const engine = createGraphEngine({ graph }),
      time = clock(),
      bad = source()
    const createSession = bad.model.createSession.bind(bad.model)
    bad.model.createSession = (input, context) => {
      const session = createSession(input, context) as SimulationSession
      return {
        ...session,
        initialFrame: { ...session.initialFrame, positions: [] }
      }
    }
    const rejected = engine.startSimulation(bad.model, {
      preview: false,
      scheduler: time.scheduler
    })
    expect(await rejected.finished).toMatchObject({
      status: 'error',
      committed: false
    })
    const healthy = source(),
      createHealthy = healthy.model.createSession.bind(healthy.model)
    let reject!: (error: unknown) => void
    healthy.model.createSession = (input, context) => ({
      ...(createHealthy(input, context) as SimulationSession),
      failure: new Promise<never>((_, fail) => {
        reject = fail
      })
    })
    const paused = engine.startSimulation(healthy.model, {
      preview: false,
      scheduler: time.scheduler
    })
    await flush()
    paused.pause()
    reject(new Error('idle transport failure'))
    await flush()
    expect(await paused.finished).toMatchObject({
      status: 'error',
      committed: false
    })
    expect(healthy.dispose).toHaveBeenCalledTimes(1)
    engine.destroy()
  })
  it('keeps previews pickable, drags transactional and pins refused at input start', async () => {
    const output = fakeRenderer(),
      time = clock()
    const engine = createGraphEngine({
      graph,
      renderer: output.renderer,
      viewport: createViewport({ width: 600, height: 400 }),
      resizeObserverFactory: null
    })
    engine.mount({ clientWidth: 600, clientHeight: 400 } as HTMLElement)
    const model = source({ delayed: true }),
      handle = engine.startSimulation(model.model, {
        scheduler: time.scheduler,
        controlledNodeIds: ['b']
      })
    await flush()
    await time.frame()
    model.reply()
    await flush()
    await time.frame()
    engine.render()
    const point = worldToScreen(engine.getViewport(), { x: 10, y: 0 })
    expect(engine.pick(point)).toMatchObject({
      type: 'node',
      nodeId: 'a',
      node: { position: { x: 10, y: 0 } }
    })
    const onDragStart = vi.fn(),
      input = createGraphInputController(engine, output.renderer, {
        onDragStart
      })
    input.pointerDown({ pointerId: 1, point })
    input.pointerMove({
      pointerId: 1,
      point: { x: point.x + 25, y: point.y + 15 }
    })
    engine.render()
    expect(output.painted().nodes[0].position).toEqual({ x: 35, y: 15 })
    expect(engine.snapshot().nodes[0].position).toEqual({ x: 0, y: 0 })
    model.reply()
    await flush()
    await time.frame()
    engine.render()
    expect(output.painted().nodes[0].position).toEqual({ x: 35, y: 15 })
    input.pointerUp({ pointerId: 1, point })
    const pinned = worldToScreen(engine.getViewport(), { x: 120, y: 0 })
    input.pointerDown({ pointerId: 2, point: pinned })
    input.pointerUp({ pointerId: 2, point: pinned })
    expect(onDragStart).toHaveBeenCalledTimes(1)
    handle.pause()
    expect(time.pending()).toBe(0)
    const heldPoint = worldToScreen(engine.getViewport(), { x: 35, y: 15 }),
      version = engine.snapshot().version
    input.pointerDown({ pointerId: 3, point: heldPoint })
    input.pointerMove({
      pointerId: 3,
      point: { x: heldPoint.x + 10, y: heldPoint.y }
    })
    handle.cancel()
    input.pointerMove({
      pointerId: 3,
      point: { x: heldPoint.x + 100, y: heldPoint.y }
    })
    input.pointerUp({ pointerId: 3, point: heldPoint })
    expect(engine.snapshot().version).toBe(version)
    engine.render()
    expect(output.painted().nodes[0].position).toEqual({ x: 0, y: 0 })
    input.dispose()
    engine.destroy()
  })
})

describe('manual force simulation source', () => {
  it('is deterministic with persistent velocity, finite fixed pins, and the old one-shot path unchanged', () => {
    const snapshot = createGraphStore(graph).snapshot(),
      fixedNodes = [
        {
          id: 'b',
          key: snapshot.nodes[1].key,
          position: snapshot.nodes[1].position!
        }
      ]
    const source = createForceSimulation({ seed: 3 }),
      left = source.createSession(snapshot, {
        fixedNodes
      }) as SimulationSession,
      right = source.createSession(snapshot, {
        fixedNodes
      }) as SimulationSession
    const before = createForceLayout().run(snapshot)
    for (let sequence = 1; sequence <= 4; sequence++) {
      const request = {
        sequence,
        ticks: 3,
        pins: fixedNodes,
        positionUpdates: []
      }
      const a = left.step(request) as SimulationFrame,
        b = right.step(request) as SimulationFrame
      expect(a).toEqual(b)
      expect(a.positions[1].position).toEqual(fixedNodes[0].position)
      expect(a.tick).toBe(sequence * 3)
    }
    expect(createForceLayout().run(snapshot)).toEqual(before)
    left.dispose()
    right.dispose()
    left.dispose()
    expect(() =>
      left.step({ sequence: 5, ticks: 1, pins: [], positionUpdates: [] })
    ).toThrow(/disposed/)
  })
  it('validates bounded budgets, geometry and sequences', () => {
    const snapshot = createGraphStore(graph).snapshot()
    expect(() => createForceSimulation({ maxNodes: 20001 })).toThrow(/budget/)
    expect(() =>
      createForceSimulation({ maxNodes: 1 }).createSession(snapshot, {
        fixedNodes: []
      })
    ).toThrow(/budget/)
    const session = createForceSimulation().createSession(snapshot, {
      fixedNodes: []
    }) as SimulationSession
    expect(() =>
      session.step({ sequence: 2, ticks: 1, pins: [], positionUpdates: [] })
    ).toThrow(/sequence/)
    session.dispose()
  })
})
