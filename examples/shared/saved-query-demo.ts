import { createGraphEngine, type GraphViewFilter } from '@graphora/engine'
import { CanvasGraphRenderer, createViewport } from '@graphora/renderer'
import { attachGraphInput } from '@graphora/interactions'
import { investigationGraph } from './investigation-data.js'
import { attachGraphQueryBuilder } from './graph-query-builder.js'
import { observeDemoFit } from './demo-fit.js'

/** One engine and the same controls in both Vanilla and the thin React host. */
export function mountSavedQueryDemo(container: HTMLElement) {
  container.innerHTML = `<h1>Bounded saved graph queries</h1><p>Find Platform roots matching numeric risk OR missing risk, then follow outgoing dependencies. The cyclic fixture includes parallel original edges.</p>
    <div data-graph tabindex="0" aria-label="Dependency graph"></div>
    <div data-builder></div>
    <button data-filter>Toggle Commerce visibility</button><button data-source>Change source risk</button><button data-invalid>Toggle invalid view</button>`
  const graph = {
    ...investigationGraph,
    nodes: investigationGraph.nodes.map((node, index) => ({
      ...node,
      attributes: {
        team: node.data!.team,
        ...(index % 2 ? { risk: index } : {})
      }
    }))
  }
  const surface = container.querySelector<HTMLElement>('[data-graph]')!
  const renderer = new CanvasGraphRenderer()
  const engine = createGraphEngine({
    graph,
    renderer,
    viewport: createViewport({
      width: surface.clientWidth || 700,
      height: 360,
      center: { x: 0, y: 50 },
      zoom: 0.8
    }),
    theme: { node: { radius: 20 }, label: { fontSize: 12 } }
  })
  engine.setStyleRules({
    edges: [
      {
        id: 'show-ids-in-query-results',
        appearance: { label: { visible: false } }
      }
    ]
  })
  engine.mount(surface)
  const detach = attachGraphInput(surface, engine, renderer)
  const commerceFilter: GraphViewFilter = {
    id: 'commerce',
    kind: 'node-filter',
    predicate: (node) => node.attributes.team !== 'Commerce'
  }
  const builder = attachGraphQueryBuilder(
    container.querySelector<HTMLElement>('[data-builder]')!,
    engine,
    {
      filterCodecIds: { commerce: 'example.commerce.v1' },
      codecs: [
        {
          id: 'example.commerce.v1',
          encode(filter) {
            if (filter.id !== 'commerce' || filter.kind !== 'node-filter')
              throw new TypeError('Unknown example filter.')
            return { version: 1 }
          },
          decode(config, descriptor) {
            if (
              descriptor.id !== 'commerce' ||
              JSON.stringify(config) !== '{"version":1}'
            )
              throw new TypeError('Invalid example filter.')
            return commerceFilter
          }
        }
      ]
    }
  )
  let hidden = false,
    invalid = false,
    revision = 0
  const filter = container.querySelector<HTMLButtonElement>('[data-filter]')!
  const updateView = () => engine.setViewFilters(hidden ? [commerceFilter] : [])
  filter.onclick = () => {
    hidden = !engine
      .getViewConfiguration()
      .filters.some((filter) => filter.id === 'commerce')
    invalid = false
    updateView()
  }
  container.querySelector<HTMLButtonElement>('[data-invalid]')!.onclick =
    () => {
      if (invalid) {
        invalid = false
        updateView()
        return
      }
      // Configuration failures preserve the last valid view. To demonstrate a
      // genuinely unavailable view, first install a valid predicate, then make
      // its source reevaluation fail (the existing engine stale-view policy).
      engine.setViewFilters([
        ...(hidden ? [commerceFilter] : []),
        {
          id: 'invalid',
          kind: 'node-filter',
          predicate() {
            if (invalid)
              throw new Error(
                'Example filter failure. Toggle invalid view to recover.'
              )
            return true
          }
        }
      ])
      invalid = true
      const node = engine.snapshot().nodes.find((node) => node.key === 'web')!
      engine.store.updateNodeAttributes(node.id, {
        ...node.attributes,
        queryFixtureRevision: ++revision
      })
    }
  container.querySelector<HTMLButtonElement>('[data-source]')!.onclick = () => {
    revision++
    engine.loadGraph({
      ...graph,
      nodes: graph.nodes.map((node) => ({
        ...node,
        attributes: { ...node.attributes, risk: revision }
      }))
    })
  }
  const stopFit = observeDemoFit(surface, engine, () => {
    const bounds = engine.store.getBounds()
    if (!bounds) return null
    return {
      minX: bounds.minX - 48,
      minY: bounds.minY - 48,
      maxX: bounds.maxX + 48,
      maxY: bounds.maxY + 48
    }
  })
  return () => {
    stopFit()
    builder.dispose()
    detach()
    engine.destroy()
    container.replaceChildren()
  }
}
