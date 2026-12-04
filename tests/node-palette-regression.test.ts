import { describe, expect, it } from 'vitest'
import { BrowserErrorCaptureEnum, Window } from 'happy-dom'
import { createGraphEngine } from '@graphspotlight/engine'
import { createViewport } from '@graphspotlight/renderer'
import { attachNodePalette, createEditHistory } from '@graphspotlight/editing'

describe('node palette placement', () => {
  it.each([false, true])(
    'rejects an explicit null position without edits (history: %s)',
    async (withHistory) => {
      const window = new Window({
        settings: { errorCapture: BrowserErrorCaptureEnum.disabled }
      })
      const palette = window.document.createElement('div')
      const container = window.document.createElement('div')
      const button = window.document.createElement('button')
      button.dataset.graphoraPaletteItem = 'relay'
      palette.append(button)
      window.document.body.append(palette, container)
      container.getBoundingClientRect = () => new window.DOMRect(0, 0, 400, 300)
      const engine = createGraphEngine({ graph: { nodes: [] } })
      const history = withHistory ? createEditHistory(engine.store) : undefined
      const added: (string | number)[] = []
      const detach = attachNodePalette(palette as never, {
        container: container as never,
        engine,
        history,
        createNode: () => ({ id: 'relay', position: null as never }),
        onAdd: (id) => added.push(id)
      })
      try {
        const source = engine.snapshot()
        expect(() =>
          button.dispatchEvent(
            new window.MouseEvent('click', { bubbles: true })
          )
        ).toThrow(expect.objectContaining({ code: 'INVALID_POSITION' }))
        button.dispatchEvent(
          new window.PointerEvent('pointerdown', {
            bubbles: true,
            pointerId: 1
          })
        )
        expect(() =>
          window.dispatchEvent(
            new window.PointerEvent('pointerup', {
              pointerId: 1,
              clientX: 100,
              clientY: 100
            })
          )
        ).toThrow(expect.objectContaining({ code: 'INVALID_POSITION' }))
        expect(engine.snapshot()).toEqual(source)
        expect(history?.getState().undoCount ?? 0).toBe(0)
        expect(added).toEqual([])
      } finally {
        detach()
        history?.dispose()
        engine.destroy()
        await window.happyDOM.close()
      }
    }
  )

  it('preserves factory positions and uses the gesture point when the factory omits one', async () => {
    const window = new Window()
    const palette = window.document.createElement('div')
    const button = window.document.createElement('button')
    button.dataset.graphoraPaletteItem = 'relay'
    palette.append(button)
    const container = window.document.createElement('div')
    window.document.body.append(palette, container)
    container.getBoundingClientRect = () => new window.DOMRect(10, 20, 400, 300)
    const center = { x: 15, y: -25 }
    const engine = createGraphEngine({
      graph: { nodes: [{ id: 'relay' }] },
      viewport: createViewport({ width: 400, height: 300, center, zoom: 2 })
    })
    const history = createEditHistory(engine.store)
    const points: { x: number; y: number }[] = []
    const added: (string | number)[] = []
    const detach = attachNodePalette(palette as never, {
      container: container as never,
      engine,
      history,
      createNode: (id, point) => {
        points.push(point)
        return points.length % 2 === 1
          ? { id, position: { x: 100, y: -75 } }
          : { id }
      },
      onAdd: (id) => added.push(id)
    })
    try {
      const drop = () => {
        button.dispatchEvent(
          new window.PointerEvent('pointerdown', {
            bubbles: true,
            pointerId: 1
          })
        )
        window.dispatchEvent(
          new window.PointerEvent('pointerup', {
            pointerId: 1,
            clientX: 273,
            clientY: 183
          })
        )
      }
      const activate = () =>
        button.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
      drop()
      drop()
      activate()
      activate()
      const dropPoint = { x: 46.5, y: -18.5 }
      expect(points).toEqual([dropPoint, dropPoint, center, center])
      expect(added).toEqual(['relay-2', 'relay-3', 'relay-4', 'relay-5'])
      expect(engine.store.getNode('relay-2')?.position).toEqual({
        x: 100,
        y: -75
      })
      expect(engine.store.getNode('relay-3')?.position).toEqual(dropPoint)
      expect(engine.store.getNode('relay-4')?.position).toEqual({
        x: 100,
        y: -75
      })
      expect(engine.store.getNode('relay-5')?.position).toEqual(center)
      expect(history.getState().undoCount).toBe(4)
      expect(history.undo().ok).toBe(true)
      expect(engine.store.getNode('relay-5')).toBeUndefined()
      expect(history.redo().ok).toBe(true)
      expect(engine.store.getNode('relay-5')?.position).toEqual(center)
    } finally {
      detach()
      history.dispose()
      engine.destroy()
      await window.happyDOM.close()
    }
  })
})
