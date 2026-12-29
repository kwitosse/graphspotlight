// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { Graph, GraphGrid, type GraphGridProps } from '@graphspotlight/react'

/** The test environment has no canvas. This one takes every call. */
function addCanvas() {
  const context = new Proxy(
    { measureText: () => ({ width: 8 }) },
    {
      get: (target, key) =>
        key in target ? target[key as keyof typeof target] : () => undefined,
      set: () => true
    }
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    context as never
  )
}

it('is a component inside Graph', async () => {
  addCanvas()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  const render = (options?: GraphGridProps) =>
    act(async () =>
      root.render(
        createElement(
          Graph,
          { graph: { nodes: [{ id: 'a' }], edges: [] }, layout: null },
          options && createElement(GraphGrid, options)
        )
      )
    )
  // The canvas of the graph itself is not hidden.
  const grids = () => host.querySelectorAll('canvas[aria-hidden]')
  await render({ size: 40 })
  expect(grids()).toHaveLength(1)
  const [canvas] = grids()
  await render({ size: 40, pattern: 'lines' })
  expect(grids()[0]).toBe(canvas)
  await render()
  expect(grids()).toHaveLength(0)
  await act(async () => root.unmount())
  vi.unstubAllGlobals()
})
