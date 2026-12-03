import { createGraphEngine } from '@graphspotlight/engine'
import {
  attachGraphCompanion,
  createGraphExploration,
  type GraphSearchOptions
} from '@graphspotlight/interactions'

export function mountFuzzySearch(
  host: HTMLElement,
  reportFocus: (key: string) => void
) {
  const engine = createGraphEngine({
    graph: {
      nodes: [
        { id: 'east', label: 'Gateway' },
        { id: 'west', label: 'Gateway' },
        { id: 'gatway', label: 'Mirror' }
      ],
      edges: [
        {
          id: 'primary',
          source: 'east',
          target: 'west',
          label: 'Gateway link'
        },
        { id: 'backup', source: 'east', target: 'west', label: 'Gateway link' }
      ]
    }
  })
  const options: GraphSearchOptions = { fuzzy: true }
  const exploration = createGraphExploration(engine, options)
  const detach = attachGraphCompanion(host, exploration)
  const unsubscribe = exploration.subscribe(({ focus }) => {
    reportFocus(
      focus?.type === 'node'
        ? `node:${focus.nodeId}`
        : focus
          ? `edge:${focus.edgeId}`
          : ''
    )
  })
  return () => {
    unsubscribe()
    detach()
    exploration.destroy()
    engine.destroy()
  }
}
