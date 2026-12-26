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
  type GraphStructure,
  type GraphStructureHost,
  type GraphStructureOptions
} from '@graphspotlight/engine'
import {
  getGraphLayers,
  missingLayersError,
  updateGraphPresentation
} from '@graphspotlight/engine/internal'
import type { GraphLayer } from '@graphspotlight/renderer'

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
})
