import { createGraphEngine } from '@graphora/engine'
import { CanvasGraphRenderer, createViewport } from '@graphora/renderer'
import { attachGraphInput } from '@graphora/interactions'
import { investigationGraph } from './investigation-data.js'
import { attachGraphQueryBuilder } from './graph-query-builder.js'

/** One engine and the same controls in both Vanilla and the thin React host. */
export function mountSavedQueryDemo(container: HTMLElement) {
  container.innerHTML = `<h1>Bounded saved graph queries</h1><p>Find Platform roots matching numeric risk OR missing risk, then follow outgoing dependencies. The cyclic fixture includes parallel original edges.</p>
    <button data-filter>Toggle Commerce visibility</button><button data-source>Change source risk</button><button data-invalid>Toggle invalid view</button>
    <div data-graph tabindex="0" aria-label="Dependency graph" style="height:360px;min-width:280px"></div><div data-builder></div>`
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
  engine.mount(surface)
  const detach = attachGraphInput(surface, engine, renderer)
  const builder = attachGraphQueryBuilder(
    container.querySelector<HTMLElement>('[data-builder]')!,
    engine
  )
  let hidden = false,
    invalid = false,
    revision = 0
  const filter = container.querySelector<HTMLButtonElement>('[data-filter]')!
  const updateView = () =>
    engine.setViewFilters(
      invalid
        ? [
            {
              id: 'invalid',
              kind: 'node-filter',
              predicate: () => {
                throw new Error(
                  'Example filter failure. Toggle invalid view to recover.'
                )
              }
            }
          ]
        : hidden
          ? [
              {
                id: 'commerce',
                kind: 'node-filter',
                predicate: (node) => node.attributes.team !== 'Commerce'
              }
            ]
          : []
    )
  filter.onclick = () => {
    hidden = !hidden
    updateView()
  }
  container.querySelector<HTMLButtonElement>('[data-invalid]')!.onclick =
    () => {
      invalid = !invalid
      updateView()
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
  const observer = new ResizeObserver(() =>
    engine.resize({ width: surface.clientWidth || 700, height: 360 })
  )
  observer.observe(surface)
  return () => {
    observer.disconnect()
    builder.dispose()
    detach()
    engine.destroy()
    container.replaceChildren()
  }
}
