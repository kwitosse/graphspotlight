// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import {
  attachGraphControls,
  createGraphEngine,
  createGraphStructure,
  type GraphCollapseChange,
  type GraphControlsHandle,
  type GraphControlsOptions,
  type GraphControlTexts,
  type GraphGroupBackgroundOptions,
  type GraphLayerRegistrar,
  type GraphMoveTexts,
  type GraphStructure,
  type GraphStructureClick,
  type GraphStructureHost,
  type GraphStructureOptions
} from '@graphspotlight/engine'
import {
  getGraphLayers,
  missingLayersError,
  updateGraphPresentation
} from '@graphspotlight/engine/internal'
import type { GraphLayer, GraphRenderer } from '@graphspotlight/renderer'
import { CARD_ATTRIBUTE } from '@graphspotlight/renderer/internal'

const graph = {
  nodes: [
    { id: 'root', position: { x: 0, y: 0 } },
    { id: 'left', position: { x: -50, y: 80 } },
    { id: 'leaf', position: { x: -50, y: 160 } }
  ],
  edges: [
    { source: 'root', target: 'left' },
    { source: 'left', target: 'leaf' }
  ]
}

function setup(first: GraphStructureOptions) {
  const added: GraphLayer[] = []
  const removed: string[] = []
  const layers: GraphLayerRegistrar = {
    addLayer(layer) {
      added.push(layer)
      const { id } = layer
      return { id, dispose: () => void removed.push(id) } as never
    }
  }
  const host = {
    onChange: vi.fn(),
    onCollapsedGroupsChange: vi.fn(),
    onCollapsedNodesChange: vi.fn(),
    onError: vi.fn()
  } satisfies GraphStructureHost
  const structure: GraphStructure = createGraphStructure(host)
  let applied = structure.update(first)
  const engine = createGraphEngine({ graph, ...applied })
  return {
    host,
    structure,
    engine,
    added,
    removed,
    layers,
    apply(options: GraphStructureOptions) {
      const next = structure.update(options)
      const { errors } = updateGraphPresentation(engine, applied, next)
      expect(errors).toEqual([])
      applied = next
    },
    visible: () => engine.viewSnapshot().nodes.map(({ id }) => String(id))
  }
}

describe('graph structure', () => {
  it('returns the same references for equal options', () => {
    const { structure } = setup({})
    const options = (): GraphStructureOptions => ({
      groups: [{ id: 'g', nodeIds: ['left', 'leaf'] }],
      collapsedGroupIds: ['g', 'gone'],
      collapsible: 'incoming',
      collapsedNodeIds: ['left']
    })
    const first = structure.update(options())
    const second = structure.update(options())
    expect(second.viewGroups).toBe(first.viewGroups)
    expect(second.viewFilters).toBe(first.viewFilters)
    expect(first.viewGroups?.collapsedGroupIds).toEqual(['g'])
    expect(structure.update({})).toEqual({})
  })

  it('starts with closed groups and keeps the filters of the app', () => {
    const { visible } = setup({
      groups: [{ id: 'g', nodeIds: ['left', 'leaf'] }],
      defaultCollapsedGroupIds: ['g'],
      viewFilters: [
        { id: 'own', kind: 'node-filter', predicate: ({ id }) => id !== 'root' }
      ]
    })
    expect(visible()).toHaveLength(1)
    expect(visible()).not.toContain('root')
  })

  it('replaces its layers only for new settings and removes them', () => {
    const { structure, engine, layers, added, removed } = setup({})
    const registrar: GraphLayerRegistrar = {
      addLayer: (layer) => layers.addLayer(layer)
    }
    const unmount = structure.mount(engine, registrar)
    expect(added).toHaveLength(0)
    const groups = [{ id: 'g', nodeIds: ['leaf'] }]
    structure.update({ groups, collapsible: true })
    expect(added.map(({ type }) => type)).toEqual(['canvas', 'html', 'html'])
    structure.update({ groups, collapsible: true, collapsedGroupIds: ['g'] })
    expect(added).toHaveLength(3)
    const groupBackground: GraphGroupBackgroundOptions = {
      padding: 10,
      nestedPadding: 5,
      fill: '#ffffff',
      stroke: '#000000'
    }
    structure.update({ groups, groupBackground, collapseControls: false })
    expect(removed).toHaveLength(3)
    expect(added).toHaveLength(4)
    unmount()
    expect(removed).toHaveLength(4)
    structure.update({ groups })
    expect(added).toHaveLength(4)
  })

  it('reports a renderer without layers once', () => {
    const { structure, engine, host } = setup({})
    structure.mount(engine, getGraphLayers({}))
    structure.update({ collapsible: true })
    structure.update({ collapsible: true, groups: [] })
    expect(host.onError).toHaveBeenCalledOnce()
    expect(host.onError).toHaveBeenCalledWith(
      missingLayersError('Drawing groups and collapse buttons')
    )
  })

  it('reports invalid box settings instead of throwing', () => {
    const { structure, engine, host, layers } = setup({})
    structure.mount(engine, layers)
    structure.update({ groups: [], groupBackground: { padding: -1 } })
    expect(host.onError).toHaveBeenCalledOnce()
  })

  it('hands out a collapse once and keeps the changed node on screen', () => {
    const { structure, engine, layers, apply, visible } = setup({
      collapsible: true,
      defaultCollapsedNodeIds: ['left']
    })
    structure.mount(engine, layers)
    expect(visible()).toEqual(['root', 'left'])
    expect(structure.takeCollapseChange()).toBeUndefined()
    apply({ collapsible: true, collapsedNodeIds: [] })
    expect(visible()).toEqual(['root', 'left', 'leaf'])
    const change: GraphCollapseChange = structure.takeCollapseChange()!
    expect(structure.takeCollapseChange()).toBeUndefined()
    expect(change.hasAnchor).toBe(true)
    expect(change.restoreAnchor()).toBeNull()
    const { center } = engine.getViewport()
    engine.store.updateNodePosition('left', { x: -20, y: 90 })
    expect(change.restoreAnchor()?.center).toEqual({
      x: center.x + 30,
      y: center.y + 10
    })

    apply({ collapsible: true, collapsedNodeIds: ['left'] })
    const next = structure.takeCollapseChange()!
    engine.store.updateNodePosition('left', { x: 40, y: 0 })
    const fitted = engine.setViewport({ zoom: 2 })
    expect(next.restoreAnchor()).toBeNull()
    expect(engine.getViewport()).toEqual(fitted)
  })

  it('opens and closes what was clicked', () => {
    const first: GraphStructureOptions = {
      groups: [{ id: 'g', nodeIds: ['leaf'] }],
      collapsible: true,
      collapseOnClick: true,
      rearrangeOnCollapse: false
    }
    const { structure, host, engine, layers } = setup(first)
    structure.mount(engine, layers)
    const onNode: GraphStructureClick = {
      nodeId: 'left',
      worldPoint: { x: -50, y: 80 }
    }
    structure.click(onNode)
    expect(host.onCollapsedNodesChange).toHaveBeenLastCalledWith(['left'])
    structure.click({ groupId: 'g', worldPoint: { x: -50, y: 160 } })
    expect(host.onCollapsedGroupsChange).toHaveBeenLastCalledWith(['g'])
    // The other nodes stay, so there is nothing to arrange.
    expect(structure.takeCollapseChange()).toBeUndefined()

    structure.update({ ...first, collapseOnClick: false })
    structure.click(onNode)
    expect(host.onCollapsedNodesChange).toHaveBeenCalledOnce()
  })
})

describe('graph controls', () => {
  it('gives the element back as it was', () => {
    const engine = createGraphEngine({ graph })
    const element = document.createElement('div')
    element.innerHTML = '<i>own</i>'
    element.setAttribute('style', 'display: none')
    const onViewportChange = vi.fn()
    const labels: GraphControlTexts = {
      zoomIn: 'Closer',
      zoomOut: 'Farther'
    }
    const options: GraphControlsOptions = { labels, onViewportChange }
    const handle: GraphControlsHandle = attachGraphControls(
      element,
      engine,
      options
    )
    const [zoomIn, zoomOut] = element.querySelectorAll('button')
    expect(element.lastElementChild!.textContent).toBe('own')
    expect(zoomIn!.getAttribute('aria-label')).toBe('Closer')
    expect(zoomOut!.getAttribute('aria-label')).toBe('Farther')
    zoomIn!.click()
    expect(onViewportChange).toHaveBeenCalledWith(engine.getViewport())
    handle.update({ showZoom: false, orientation: 'horizontal' })
    expect(zoomIn!.style.display).toBe('none')
    expect(element.style.flexDirection).toBe('row')
    engine.destroy()
    zoomIn!.click()
    expect(onViewportChange).toHaveBeenCalledOnce()
    handle()
    expect(element.outerHTML).toBe(
      '<div style="display: none"><i>own</i></div>'
    )
  })

  it('fits with the given options and can leave the fit button out', () => {
    const engine = createGraphEngine({ graph })
    engine.setViewport({ width: 400, height: 300 })
    const element = document.createElement('div')
    const fitToView = vi.spyOn(engine, 'fitToView')
    const labels: GraphControlTexts = { fitToView: 'Everything' }
    const options: GraphControlsOptions = { labels, fitOptions: { padding: 7 } }
    const controls = attachGraphControls(element, engine, options)
    const fit = element.querySelector<HTMLButtonElement>(
      '[aria-label="Everything"]'
    )!
    fit.click()
    expect(fitToView).toHaveBeenCalledWith({ padding: 7 })
    const { showFitToView }: GraphControlsOptions = { showFitToView: false }
    controls.update({ labels, showFitToView })
    expect(fit.style.display).toBe('none')
    controls()
  })

  describe('move button', () => {
    function moving(selectedNodeIds: string[], texts?: GraphMoveTexts) {
      const engine = createGraphEngine({
        graph,
        resizeObserverFactory: null,
        renderer: {
          mount: () => undefined,
          render: () => undefined,
          resize: () => undefined,
          unmount: () => undefined,
          pick: () => null,
          destroy: () => undefined
        } as unknown as GraphRenderer
      })
      const surface = document.body.appendChild(document.createElement('div'))
      // These tests also run in a real browser, where the layout counts.
      surface.style.cssText =
        'position:fixed;left:0;top:0;width:400px;height:300px'
      const canvas = surface.appendChild(document.createElement('canvas'))
      canvas.setAttribute('data-graphora-renderer', 'canvas-2d')
      canvas.style.cssText =
        'position:absolute;left:0;top:0;width:400px;height:300px'
      engine.mount(surface)
      engine.setViewport({ width: 400, height: 300, center: { x: 0, y: 0 } })
      engine.setInteractionState({
        ...engine.getInteractionState(),
        selectedNodeIds
      })
      const panel = surface.appendChild(document.createElement('div'))
      const controls = attachGraphControls(panel, engine, {
        showMove: true,
        labels: texts
      })
      const button = panel.querySelectorAll('button')[3]!
      const seen: string[] = []
      surface.addEventListener('pointerup', () => seen.push('up'))
      surface.addEventListener('pointercancel', () => seen.push('cancel'))
      const pointer = (type: string, x: number, y: number, init = {}) =>
        canvas.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            pointerId: 1,
            isPrimary: true,
            clientX: x,
            clientY: y,
            ...init
          })
        )
      const key = (name: string) =>
        button.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: name,
            bubbles: true,
            cancelable: true
          })
        )
      const place = (id: string) => engine.store.getNode(id)!.position
      const isPressed = () => button.getAttribute('aria-pressed') === 'true'
      const said = () => panel.querySelector('[role=status]')!.textContent
      const click = (x: number, y: number) => {
        pointer('pointerdown', x, y)
        pointer('pointerup', x, y)
      }
      return {
        engine,
        surface,
        canvas,
        panel,
        controls,
        button,
        seen,
        pointer,
        click,
        key,
        place,
        isPressed,
        said
      }
    }

    it('moves the selected node to the next click', () => {
      const graph = moving(['root'])
      const { button, canvas, click, place, seen, isPressed, said } = graph
      expect(button.getAttribute('aria-label')).toBe('Move selection')
      button.click()
      expect(isPressed()).toBe(true)
      expect(canvas.style.cursor).toBe('crosshair')
      expect(said()).toContain('Click the new place')
      click(260, 170)
      expect(place('root')).toEqual({ x: 60, y: 20 })
      // The graph must not take the same click as a selection.
      expect(seen).toEqual(['cancel'])
      expect(isPressed()).toBe(false)
      expect(canvas.style.cursor).toBe('')
      expect(said()).toBe('')
      click(100, 100)
      expect(place('root')).toEqual({ x: 60, y: 20 })
      expect(seen).toEqual(['cancel', 'up'])
    })

    it('takes a click on a node card as the new place', () => {
      const { button, surface, place } = moving(['root'])
      const card = surface.appendChild(document.createElement('div'))
      card.setAttribute(CARD_ATTRIBUTE, '')
      button.click()
      for (const type of ['pointerdown', 'pointerup'])
        card.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            pointerId: 1,
            isPrimary: true,
            clientX: 230,
            clientY: 160
          })
        )
      expect(place('root')).toEqual({ x: 30, y: 10 })
    })

    it('keeps the arrangement of several nodes and lets people pan', () => {
      const { button, pointer, click, place, seen, isPressed } = moving([
        'root',
        'left'
      ])
      button.click()
      pointer('pointerdown', 10, 10)
      pointer('pointerup', 80, 10)
      expect(seen).toEqual(['up'])
      // A second finger zooms.
      pointer('pointerdown', 10, 10)
      pointer('pointerdown', 90, 90, { pointerId: 2, isPrimary: false })
      pointer('pointerup', 10, 10)
      expect(place('root')).toEqual({ x: 0, y: 0 })
      expect(isPressed()).toBe(true)
      click(200, 150)
      expect(place('root')).toEqual({ x: 25, y: -40 })
      expect(place('left')).toEqual({ x: -25, y: 40 })
      expect(place('leaf')).toEqual({ x: -50, y: 160 })
    })

    it('moves in steps with the arrow keys and stops with Escape', () => {
      const texts: GraphMoveTexts = {
        move: 'Verschieben',
        moveHint: 'Neuen Platz anklicken',
        moved: ({ x, y }) => `${x} / ${y}`
      }
      const { button, key, place, said, isPressed, controls } = moving(
        ['root'],
        texts
      )
      expect(button.title).toBe('Verschieben')
      key('ArrowRight')
      expect(place('root')).toEqual({ x: 0, y: 0 })
      button.click()
      expect(said()).toBe('Neuen Platz anklicken')
      key('ArrowRight')
      key('ArrowRight')
      key('ArrowUp')
      expect(place('root')).toEqual({ x: 20, y: -10 })
      expect(said()).toBe('20 / -10')
      controls.update({ showMove: true })
      key('ArrowLeft')
      expect(said()).toBe('Moved 10 right, 10 up')
      key('Escape')
      expect(isPressed()).toBe(false)
      key('ArrowRight')
      expect(place('root')).toEqual({ x: 10, y: -10 })
    })

    it('stops without an error when the graph is destroyed', () => {
      const { engine, button, controls } = moving(['root'])
      const errors = vi.spyOn(globalThis, 'queueMicrotask')
      button.click()
      expect(() => engine.destroy()).not.toThrow()
      expect(errors).not.toHaveBeenCalled()
      controls()
    })

    it('needs a movable node and leaves nothing behind', () => {
      const { engine, button, panel, controls, isPressed } = moving([])
      expect(button.getAttribute('aria-disabled')).toBe('true')
      button.click()
      expect(isPressed()).toBe(false)
      controls.update({ showMove: false })
      expect(button.style.display).toBe('none')
      expect(panel.querySelector('[role=status]')).toBeNull()
      controls.update({ showMove: true })
      controls()
      expect(panel.childElementCount).toBe(0)
      engine.destroy()
    })

    it('shows the graph and the buttons in full screen', () => {
      const { engine, panel, controls } = moving([])
      // A real browser only allows it after a click by a person.
      let shown: Element | null = null
      const show = async (element: Element | null) => {
        shown = element
        document.dispatchEvent(new Event('fullscreenchange'))
      }
      Object.defineProperties(document, {
        fullscreenEnabled: { configurable: true, value: true },
        fullscreenElement: { configurable: true, get: () => shown },
        exitFullscreen: { configurable: true, value: () => show(null) }
      })
      HTMLElement.prototype.requestFullscreen = function () {
        return show(this)
      }
      const button = panel.querySelectorAll('button')[4]!
      expect(button.style.display).toBe('none')
      controls.update({ showFullScreen: true, labels: { fullScreen: 'Groß' } })
      expect(button.style.display).toBe('grid')
      expect(button.title).toBe('Groß')
      button.click()
      expect(document.fullscreenElement).toBe(panel.parentElement)
      expect(button.getAttribute('aria-pressed')).toBe('true')
      button.click()
      expect(button.getAttribute('aria-pressed')).toBe('false')
      button.click()
      controls.update({ showFullScreen: false })
      expect(document.fullscreenElement).toBeNull()
      expect(button.style.display).toBe('none')
      controls()
      engine.destroy()
    })
  })
})
