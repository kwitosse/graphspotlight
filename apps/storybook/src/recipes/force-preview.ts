import {
  createGraphEngine,
  type GraphEngineSimulationEvent,
  type GraphSimulationHandle,
  type GraphSimulationResult
} from '@graphspotlight/engine'
import {
  createBrowserWorkerForceSimulation,
  type BrowserWorkerForceSimulationOptions,
  type ForceSimulationWorkerRequest,
  type ForceSimulationWorkerResponse,
  type SimulationWorkerLike
} from '@graphspotlight/layouts/browser'
import type { SimulationSource } from '@graphspotlight/layouts'
import {
  CanvasGraphRenderer,
  type GraphRenderFrame,
  type RenderSnapshot
} from '@graphspotlight/renderer'

export type PreviewAction =
  | 'preview'
  | 'step'
  | 'reheat'
  | 'resume'
  | 'commit'
  | 'discard'
  | 'test timeout'

class ObservedForceRenderer extends CanvasGraphRenderer {
  visible?: RenderSnapshot
  override render(snapshot: RenderSnapshot, frame?: GraphRenderFrame) {
    super.render(snapshot, frame)
    this.visible = snapshot
  }
}

export function mountForcePreview(
  host: HTMLElement,
  publish: (value: unknown) => void
) {
  const renderer = new ObservedForceRenderer()
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'entry', label: 'Pinned entry', position: { x: -78, y: 0 } },
        { id: 'relay', label: 'Movable relay', position: { x: 25, y: -15 } },
        { id: 'storage', label: 'Managed storage', position: { x: 90, y: 25 } }
      ],
      edges: [
        { id: 'feed', source: 'entry', target: 'relay' },
        { id: 'save', source: 'relay', target: 'storage' }
      ]
    },
    renderer
  })
  engine.mount(host)
  let handle: GraphSimulationHandle | undefined
  let result: GraphSimulationResult | undefined
  let sourceVersion = engine.snapshot().version
  let initial: number | undefined
  let terminated = 0
  let releasedListeners = 0
  let openedHealthChannel = false
  let running = true
  let packets: { type: string; sequence: number }[] = []
  let events: unknown[] = []
  let action: PreviewAction | 'ready' = 'ready'
  let dropStep = false

  function read() {
    if (!running) return
    engine.render()
    const progress = handle?.getProgress()
    publish({
      action,
      status: handle?.getStatus(),
      progress: progress && {
        sequence: progress.sequence,
        tick: progress.tick,
        alpha: progress.alpha
      },
      result: result && {
        status: result.status,
        reason: result.reason,
        committed: result.committed,
        appliedVersion: result.appliedVersion,
        error:
          result.error instanceof Error ? result.error.message : result.error
      },
      initial,
      sourceVersion,
      canonicalVersion: engine.snapshot().version,
      previewPositions: renderer.visible?.nodes.map(({ id, position }) => ({
        id,
        position
      })),
      nodes: engine
        .snapshot()
        .nodes.map((node) => ({ id: node.id, position: node.position })),
      events,
      openedHealthChannel,
      packets,
      terminated,
      releasedListeners
    })
  }

  const record = (event: GraphEngineSimulationEvent) => {
    switch (event.type) {
      case 'simulation:started':
        events.push({
          type: event.type,
          runId: event.runId,
          simulationName: event.simulationName,
          snapshotVersion: event.snapshotVersion
        })
        break
      case 'simulation:progress':
        events.push({
          type: event.type,
          runId: event.runId,
          simulationName: event.simulationName,
          snapshotVersion: event.snapshotVersion,
          sequence: event.progress.sequence
        })
        break
      case 'simulation:terminal':
        events.push({
          type: event.type,
          runId: event.runId,
          simulationName: event.simulationName,
          snapshotVersion: event.snapshotVersion,
          terminalStatus: event.result.status
        })
        break
    }
  }
  const off = [
    engine.onLifecycle('simulation:started', record),
    engine.onLifecycle('simulation:progress', record),
    engine.onLifecycle('simulation:terminal', record)
  ]
  const settings: BrowserWorkerForceSimulationOptions = {
    alphaDecay: 0.06,
    alphaMin: 0.02,
    velocityDecay: 0.4,
    maxNodes: 20,
    maxEdges: 24,
    timeoutMs: 2000,
    workerFactory: () => {
      const worker = new Worker(
        new URL('./force-preview-worker.ts', import.meta.url),
        { type: 'module' }
      )
      worker.addEventListener(
        'message',
        (message: MessageEvent<ForceSimulationWorkerResponse>) => {
          packets.push({
            type: message.data.type,
            sequence: message.data.sequence
          })
        }
      )
      const socket: SimulationWorkerLike = {
        postMessage(raw) {
          const message = raw as ForceSimulationWorkerRequest
          if (message.type === 'step') {
            packets.push({ type: message.type, sequence: message.sequence })
            if (dropStep) return
          } else {
            packets.push({ type: message.type, sequence: message.sequence })
          }
          worker.postMessage(message)
        },
        addEventListener: worker.addEventListener.bind(worker),
        removeEventListener(type, listener) {
          releasedListeners++
          worker.removeEventListener(type, listener)
        },
        terminate() {
          terminated++
          worker.terminate()
        }
      }
      return socket
    }
  }
  const transport = createBrowserWorkerForceSimulation(settings)
  const source: SimulationSource = {
    name: transport.name,
    async createSession(input, context) {
      const session = await transport.createSession(input, context)
      if (context.signal?.aborted) {
        session.dispose()
        throw context.signal.reason
      }
      initial = session.initialFrame.tick
      openedHealthChannel = session.failure !== undefined
      return session
    }
  }
  async function update(next: PreviewAction) {
    action = next
    if (next === 'preview' || next === 'test timeout') {
      handle?.dispose()
      packets = []
      events = []
      initial = undefined
      result = undefined
      sourceVersion = engine.snapshot().version
      dropStep = next === 'test timeout'
      handle = engine.startSimulation(source, {
        preview: true,
        maxFramesPerSecond: 30,
        ticksPerFrame: 4,
        maxTicks: 48,
        fixedNodeIds: ['entry'],
        controlledNodeIds: ['storage']
      })
      handle.pause()
      await handle.step()
      if (next === 'test timeout') result = await handle.finished
    } else if (next === 'step') {
      await handle?.step()
    } else if (next === 'reheat' && handle) {
      handle.reheat(0.85)
      await handle.step()
    } else if (next === 'resume' && handle) {
      const resumed = handle
      await new Promise<void>((resolve) => {
        const stop = engine.onLifecycle('simulation:progress', () => {
          resumed.pause()
          stop()
          resolve()
        })
        resumed.resume()
        void resumed.finished.then(() => {
          stop()
          resolve()
        })
      })
    } else if (handle) {
      if (next === 'commit') handle.stop({ commit: true })
      else handle.dispose()
      result = await handle.finished
    }
    read()
  }
  read()
  return {
    update,
    destroy() {
      running = false
      handle?.dispose()
      off.forEach((unsubscribe) => unsubscribe())
      engine.destroy()
    }
  }
}
