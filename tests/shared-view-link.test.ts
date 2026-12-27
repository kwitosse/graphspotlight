import { describe, expect, it } from 'vitest'
import {
  captureSavedView,
  createGraphEngine,
  type GraphViewFilter
} from '@graphspotlight/engine'
import { CanvasGraphRenderer } from '@graphspotlight/renderer'
import {
  createViewStore,
  openSharedView
} from '../apps/storybook/src/recipes/shared-view-link.js'

const engineWith = (ids: readonly string[]) =>
  createGraphEngine<{ team: 'Shop' | 'Data' }>({
    graph: {
      nodes: ids.map((id, index) => ({
        id,
        position: { x: index * 50, y: 0 },
        data: { team: id === 'data' ? 'Data' : 'Shop' }
      })),
      edges: []
    },
    renderer: new CanvasGraphRenderer()
  })
const codec = (id: string) => ({
  id,
  encode: () => null,
  decode: (
    _config: unknown,
    filter: { readonly id: string }
  ): GraphViewFilter<{ team: 'Shop' | 'Data' }> => ({
    id: filter.id,
    kind: 'node-filter',
    predicate: (node) => node.data?.team !== 'Data'
  })
})

describe('shared view link', () => {
  it('answers a stranger as if the reference did not exist', () => {
    const engine = engineWith(['a'])
    const store = createViewStore(['ana', 'ben'])
    const view = captureSavedView(engine)
    const reference = store.save('ana', view)!
    expect(reference).toMatch(/^[0-9a-f-]{36}$/)
    expect(store.save('guest', view)).toBeNull()
    expect(store.open('guest', reference)).toBe(store.open('ben', 'unknown'))
    expect(JSON.parse(store.open('ben', reference)!)).toEqual(view)
    engine.destroy()
  })

  it('restores what is left and names what is not', () => {
    const sender = engineWith(['a', 'b', 'data'])
    const known = codec('team-v1')
    sender.setViewFilters([
      known.decode(null, { id: 'team' }),
      known.decode(null, { id: 'busy' })
    ])
    sender.setInteractionState({
      ...sender.getInteractionState(),
      selectedNodeIds: ['a', 'b']
    })
    sender.setViewport({ center: { x: 7, y: 8 }, zoom: 2 })
    const text = JSON.stringify(
      captureSavedView(sender, {
        codecs: [known, codec('busy-v2')],
        filterCodecIds: { team: 'team-v1', busy: 'busy-v2' }
      })
    )
    const recipient = engineWith(['a', 'data'])
    expect(openSharedView(recipient, text, { codecs: [known] })).toEqual([
      'b is no longer in the graph.',
      'This version of the app has no filter "busy".'
    ])
    expect(recipient.getInteractionState().selectedNodeIds).toEqual(['a'])
    expect(recipient.viewSnapshot().nodes.map(({ id }) => id)).toEqual(['a'])
    expect(recipient.getViewport()).toMatchObject({
      center: { x: 7, y: 8 },
      zoom: 2
    })
    sender.destroy()
    recipient.destroy()
  })
})
