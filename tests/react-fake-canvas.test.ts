// @vitest-environment happy-dom
import * as React from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { Graph } from '@graphspotlight/react'

const original = HTMLCanvasElement.prototype.getContext
afterEach(() => {
  HTMLCanvasElement.prototype.getContext = original
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// docs/guides/testing.md tells people to load this file in their tests.
it('Graph works in a test with the fake canvas of the guide', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  await import('../docs/recipes/fake-canvas')
  const errors = vi.spyOn(console, 'error')
  const onSelectionChange = vi.fn()
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const show = (...names: string[]) =>
    act(async () =>
      root.render(
        React.createElement(Graph, {
          graph: { nodes: names.map((id) => ({ id, label: id })), edges: [] },
          onSelectionChange
        })
      )
    )
  const options = () =>
    [...container.querySelectorAll('[role="option"]')].map(
      (option) => option.getAttribute('aria-label') ?? option.textContent
    )

  await show('Orders', 'Payments')
  await vi.waitFor(() => expect(options()).toHaveLength(2))
  await act(async () =>
    container
      .querySelectorAll('[role="option"]')[1]!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
  )
  expect(onSelectionChange).toHaveBeenCalledOnce()
  await show('Orders')
  await vi.waitFor(() => expect(options()).toHaveLength(1))
  expect(errors).not.toHaveBeenCalled()
  await act(async () => root.unmount())
})
