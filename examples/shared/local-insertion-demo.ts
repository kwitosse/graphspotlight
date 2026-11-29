import type { RawGraph } from '@graphspotlight/core'
import type {
  GraphEngine,
  LayoutUpdateController,
  LayoutUpdatePolicy
} from '@graphspotlight/engine'
import {
  createHtmlNodeLayer,
  fitBounds,
  type CanvasGraphRenderer,
  type GraphLayerHandle
} from '@graphspotlight/renderer'
import type { LayoutDemoNode } from './layout-update-demo.js'

/** Application fixtures only; all sizing is owned by the existing HTML layer. */
export function attachLocalInsertionDemo(
  engine: GraphEngine<LayoutDemoNode>,
  renderer: CanvasGraphRenderer<LayoutDemoNode>,
  updates: LayoutUpdateController,
  controls: HTMLElement,
  initial: () => RawGraph<LayoutDemoNode>,
  beforePrepare: () => void,
  message: (text: string) => void
): () => void {
  const details = document.createElement('details'),
    summary = document.createElement('summary'),
    explanation = document.createElement('p'),
    actions = document.createElement('div'),
    ready = document.createElement('p'),
    lifetime = new AbortController(),
    cleanups: Array<() => void> = [],
    choices: HTMLButtonElement[] = []
  details.className = 'insertion-demo'
  summary.textContent = 'Measured local insertion scenarios'
  explanation.textContent =
    'Prepare resets this fixture and filters, preserving the current camera. Existing HTML-layer cards supply variable rectangular body measurements. Clearance is asymmetric in world units: top 8, right 20, bottom 12, left 4. Choose free insertion, permitted local space creation, or a pinned conflict. Source additions remain committed if placement fails.'
  ready.setAttribute('data-insertion-fixture-status', '')
  ready.textContent = 'Prepare the fixture before choosing a scenario.'
  actions.className = 'insertion-actions'
  details.append(summary, explanation, actions, ready)
  controls.append(details)
  let layer: GraphLayerHandle | null = null,
    disposed = false,
    prepared = false,
    busy = false,
    used = false
  const policy = (release = false, pin = false): LayoutUpdatePolicy => ({
    mode: 'manual',
    fixedNodeIds: pin ? ['gateway', 'space'] : ['gateway'],
    controlledNodeIds: ['database'],
    releaseNodeIds: ['space'],
    maxHops: 1,
    insertion: { maxLocalDisplacement: release ? 160 : 0 },
    measureNodes: { padding: { top: 8, right: 20, bottom: 12, left: 4 } },
    regions: [
      {
        nodeKeys: ['space'],
        bounds: {
          minX: -220,
          minY: -180,
          maxX: 220,
          maxY: 180,
          width: 440,
          height: 360
        }
      }
    ]
  })
  const sync = () => {
    prepare.disabled = busy
    for (const button of choices) button.disabled = !prepared || used || busy
  }
  function button(text: string, action: () => Promise<void>) {
    const element = document.createElement('button')
    element.type = 'button'
    element.textContent = text
    const click = () => {
      if (disposed || busy) return
      busy = true
      sync()
      void Promise.resolve()
        .then(() => {
          if (!disposed) return action()
        })
        .catch((error) => {
          if (!disposed) {
            ready.textContent =
              error instanceof Error
                ? error.message.slice(0, 256)
                : 'Fixture action failed.'
            message(ready.textContent)
          }
        })
        .finally(() => {
          busy = false
          if (!disposed) sync()
        })
    }
    element.addEventListener('click', click)
    cleanups.push(() => element.removeEventListener('click', click))
    actions.append(element)
    return element
  }
  function waitForCards(
    expectedPosition = engine.getPositionRevision(),
    expectedPolicy = updates.getState().policyRevision
  ): Promise<(checkPosition?: boolean) => boolean> {
    const snapshot = engine.snapshot(),
      expected = snapshot.version,
      ids = snapshot.nodes.map((node) => String(node.id)),
      view = engine.getViewState(),
      viewId = view.status === 'current' ? view.snapshot.view?.id : undefined,
      viewVersion =
        view.status === 'current' ? view.snapshot.view?.version : undefined
    const isCurrent = (checkPosition = true) => {
      if (
        disposed ||
        engine.getDiagnostics().runtime.destroyed ||
        engine.snapshot().version !== expected ||
        (checkPosition && engine.getPositionRevision() !== expectedPosition) ||
        updates.getState().policyRevision !== expectedPolicy
      )
        return false
      const current = engine.getViewState()
      return (
        current.status === 'current' &&
        current.snapshot.view?.id === viewId &&
        current.snapshot.view?.version === viewVersion
      )
    }
    return new Promise<(checkPosition?: boolean) => boolean>(
      (resolve, reject) => {
        let settled = false
        const finish = (error?: Error) => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          off()
          lifetime.signal.removeEventListener('abort', abort)
          if (error) reject(error)
          else resolve(isCurrent)
        }
        const check = () => {
          if (disposed || engine.getDiagnostics().runtime.destroyed) {
            finish(new Error('Fixture disposed before measurements.'))
            return
          }
          if (!isCurrent()) {
            finish(
              new Error(
                'Source, view, policy or position ownership changed while measuring; prepare or request again.'
              )
            )
            return
          }
          const measured = new Set(
            engine.getNodeMeasurements().map((node) => String(node.id))
          )
          if (ids.every((id) => measured.has(id))) finish()
        }
        const off = engine.onAnyLifecycle((event) => {
            if (event.type === 'render:after') check()
          }),
          abort = () =>
            finish(new Error('Fixture disposed before measurements.')),
          timer = setTimeout(
            () =>
              finish(
                new Error(
                  'Cards are not measured in the current view. Focus the fixture explicitly and retry.'
                )
              ),
            1000
          )
        lifetime.signal.addEventListener('abort', abort, { once: true })
        check()
      }
    )
  }
  function mountCards() {
    layer = renderer.addLayer(
      createHtmlNodeLayer<LayoutDemoNode>({
        id: 'layout-insertion-cards',
        label: 'Measured insertion cards',
        measurements: engine,
        maxMounted: 8,
        minZoom: 0,
        overscan: 2000,
        mountCard(content, initialContext) {
          const article = document.createElement('article'),
            title = document.createElement('strong'),
            caption = document.createElement('span')
          article.className = 'insertion-card'
          const update = (context: typeof initialContext) => {
            const role = context.node.data?.role ?? 'gateway'
            article.dataset.role = role
            article.style.width = `${({ gateway: 140, database: 150, local: 120, wide: 160, tall: 90, offered: 80 } as Record<string, number>)[role] ?? 120}px`
            article.style.minHeight =
              role === 'tall' ? '110px' : role === 'local' ? '72px' : '48px'
            title.textContent = context.node.label ?? String(context.node.id)
            caption.textContent =
              role === 'local'
                ? 'Explicit local release only'
                : role === 'offered'
                  ? 'Offered position stays fixed'
                  : 'Measured HTML rectangle'
          }
          article.append(title, caption)
          content.append(article)
          update(initialContext)
          return { update }
        }
      })
    )
  }
  const prepare = button('Prepare measured fixture', async () => {
    if (disposed) return
    ready.textContent =
      'Preparing measured fixture; the current camera is retained.'
    message(ready.textContent)
    prepared = false
    used = false
    beforePrepare()
    updates.setPolicy(policy())
    layer?.dispose()
    layer = null
    const graph = initial()
    engine.loadGraph({
      ...graph,
      nodes: [
        ...graph.nodes,
        {
          id: 'space',
          label: 'Movable old card',
          data: { role: 'local' },
          position: { x: 0, y: 0 },
          attributes: { team: 'runtime', preserve: true }
        }
      ]
    })
    mountCards()
    const isCurrent = await waitForCards()
    if (disposed) return
    if (!isCurrent())
      throw new Error('Fixture changed during measurement preparation.')
    prepared = true
    ready.textContent =
      'Three existing cards measured. Their source fields and current camera form the baseline.'
    message(ready.textContent)
  })
  async function insert(kind: 'free' | 'local' | 'blocked') {
    if (!prepared || used || disposed) return
    used = true
    ready.textContent =
      'Measuring source additions before placement. Their source data is retained if placement fails.'
    message(ready.textContent)
    updates.setPolicy(policy(kind === 'local', kind === 'blocked'))
    const expectedPosition = engine.getPositionRevision(),
      expectedPolicy = updates.getState().policyRevision
    if (kind === 'free')
      engine.store.applyBatch([
        {
          type: 'add-node',
          node: {
            id: 'insert-wide',
            label: 'New wide card',
            data: { role: 'wide' }
          }
        },
        {
          type: 'add-node',
          node: {
            id: 'insert-island',
            label: 'New isolated tall card',
            data: { role: 'tall' }
          }
        },
        {
          type: 'add-edge',
          edge: {
            id: 'insert-gateway-wide',
            source: 'gateway',
            target: 'insert-wide',
            directed: true
          }
        }
      ])
    else
      engine.store.applyBatch([
        {
          type: 'add-node',
          node: {
            id: 'insert-offered',
            label: 'New fixed card',
            data: { role: 'offered' },
            position: { x: 0, y: 0 }
          }
        },
        {
          type: 'add-edge',
          edge: {
            id: 'insert-space-offered',
            source: 'space',
            target: 'insert-offered',
            directed: true
          }
        }
      ])
    const isCurrent = await waitForCards(expectedPosition, expectedPolicy)
    if (disposed) return
    if (!isCurrent())
      throw new Error(
        'Measurement intent became stale before layout admission.'
      )
    const result = await updates.request({
      addedNodeIds:
        kind === 'free' ? ['insert-wide', 'insert-island'] : ['insert-offered'],
      anchorNodeId: 'space',
      kind: kind === 'free' ? 'new-nodes' : 'local',
      // Scoped Engine admission now owns position revisions (including its own acquire).
      isCurrent: () => isCurrent(false)
    }).finished
    if (disposed) return
    const report = result.insertion
    ready.textContent = `Placement ${result.status}: ${report?.status ?? result.reason}. ${report?.affectedVerification === 'complete' ? 'Affected rectangles verified.' : 'No verified position patch.'} Unchanged old-old overlaps: ${report?.stationaryOverlaps === null || report?.stationaryOverlaps === undefined ? 'not fully inspected' : report.stationaryOverlaps}. Source additions remain present; larger relayout and camera focus are explicit. Prepare the fixture again before choosing another scenario.`
    message(ready.textContent)
  }
  choices.push(
    button('Insert measured cards in free space', () => insert('free')),
    button('Create space with explicit local release', () => insert('local')),
    button('Diagnose blocked pinned insertion', () => insert('blocked'))
  )
  const focus = document.createElement('button')
  focus.type = 'button'
  focus.textContent = 'Focus fixture explicitly'
  const focusFixture = () => {
    if (disposed) return
    const points = engine
      .snapshot()
      .nodes.flatMap((node) => (node.position ? [node.position] : []))
    if (!points.length) return
    const minX = Math.min(...points.map((point) => point.x)) - 160,
      maxX = Math.max(...points.map((point) => point.x)) + 160,
      minY = Math.min(...points.map((point) => point.y)) - 120,
      maxY = Math.max(...points.map((point) => point.y)) + 120
    engine.setViewport(
      fitBounds(
        engine.getViewport(),
        { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY },
        { padding: 40 }
      )
    )
    message(
      'Camera focus changed explicitly. Prepare again if a prior measurement deadline expired.'
    )
  }
  focus.addEventListener('click', focusFixture)
  cleanups.push(() => focus.removeEventListener('click', focusFixture))
  actions.append(focus)
  sync()
  return () => {
    if (disposed) return
    disposed = true
    lifetime.abort()
    cleanups
      .splice(0)
      .reverse()
      .forEach((cleanup) => cleanup())
    layer?.dispose()
    layer = null
    details.remove()
  }
}
