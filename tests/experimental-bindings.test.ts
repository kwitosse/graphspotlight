import '@angular/compiler'
import { reflectComponentType } from '@angular/core'
import { render } from 'svelte/server'
import { describe, expect, it, vi } from 'vitest'
import { GraphComponent } from '@graphspotlight/angular'
import { Graph } from '@graphspotlight/svelte'

describe('experimental bindings', () => {
  it('renders the Svelte host during SSR without constructing a layout', () => {
    const createLayout = vi.fn()
    const ready = vi.fn()
    const view = render(Graph, {
      props: {
        graph: { nodes: [], edges: [] },
        ariaLabel: 'Service graph',
        createLayout,
        onready: ready
      }
    })
    expect(view.body).toContain('aria-label="Service graph"')
    expect(view.body).not.toContain('<canvas')
    expect(createLayout).not.toHaveBeenCalled()
    expect(ready).not.toHaveBeenCalled()
  })

  it('registers the Angular component with signal inputs and standalone outputs', () => {
    const metadata = reflectComponentType(GraphComponent)
    expect(metadata?.selector).toBe('graphspotlight-graph')
    expect(metadata?.isStandalone).toBe(true)
    expect(metadata?.inputs).toEqual(
      expect.arrayContaining([
        ...['graph', 'styleRules', 'edgeAnchors', 'viewFilters'].map(
          (templateName) =>
            expect.objectContaining({ templateName, isSignal: true })
        ),
        expect.objectContaining({
          templateName: 'createLayout',
          isSignal: true
        })
      ])
    )
    expect(metadata?.outputs.map(({ templateName }) => templateName)).toEqual(
      expect.arrayContaining(['selectionChange', 'nodeDoubleClick'])
    )
  })
})
