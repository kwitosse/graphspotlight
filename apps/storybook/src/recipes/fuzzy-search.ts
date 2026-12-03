import { createGraphEngine } from '@graphspotlight/engine'
import {
  attachGraphResultList,
  createGraphExploration,
  type ExplorationState,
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
          id: 'gatway-route',
          source: 'east',
          target: 'gatway',
          label: 'Health check'
        },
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
  const label = host.ownerDocument.createElement('label')
  label.textContent = 'Search graph items '
  const search = host.ownerDocument.createElement('input')
  search.type = 'search'
  label.append(search)
  host.append(label)
  const results = attachGraphResultList(host, {
    label: 'Graph items',
    onActivate: (target) => exploration.focus(target)
  })
  const onInput = () => exploration.setQuery(search.value)
  search.addEventListener('input', onInput)

  function render({ items, announcement, focus }: ExplorationState) {
    results.update({
      status: items.length ? 'ready' : 'empty',
      message: announcement,
      rows: items.map((item) => ({
        key: item.key,
        target: item.target,
        label: `${item.label} (${item.key})`,
        description: '',
        available: item.visible,
        unavailableReason: item.hiddenReason
      }))
    })
    reportFocus(
      focus?.type === 'node'
        ? `node:${focus.nodeId}`
        : focus
          ? `edge:${focus.edgeId}`
          : ''
    )
  }
  const unsubscribe = exploration.subscribe(render)
  render(exploration.getState())
  return () => {
    unsubscribe()
    search.removeEventListener('input', onInput)
    label.remove()
    results.dispose()
    exploration.destroy()
    engine.destroy()
  }
}
