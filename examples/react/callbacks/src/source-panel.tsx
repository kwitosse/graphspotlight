import * as React from 'react'
import type { GraphEngine, GraphExtension } from '@graphspotlight/engine'
import { useGraphSelector, useGraphExtension } from '@graphspotlight/react'

const metrics = {
  factories: 0,
  setups: 0,
  disposals: 0,
  active: 0,
  graphEvents: 0
}
function publish() {
  const output = document.querySelector<HTMLOutputElement>(
    '#react-extension-status'
  )
  if (!output) return
  output.dataset.state = JSON.stringify(metrics)
  output.value = `Active extensions: ${metrics.active}; setups: ${metrics.setups}; disposed instances: ${metrics.disposals}.`
}

export const SourcePanel = React.memo(function SourcePanel({
  engine
}: {
  engine: GraphEngine
}) {
  const count = useGraphSelector(
    engine,
    (snapshot) => snapshot?.nodes.length ?? 0
  )
  const renders = React.useRef(0)
  renders.current++
  const [enabled, setEnabled] = React.useState(true)
  const factory = React.useCallback((): GraphExtension => {
    metrics.factories++
    return {
      id: 'react-source-panel',
      category: 'behavior',
      activate(context) {
        metrics.active++
        metrics.setups++
        publish()
        context.onCleanup(
          context.engine.on('graph:changed', () => {
            metrics.graphEvents++
            publish()
          })
        )
        context.onCleanup(() => {
          metrics.active--
          publish()
        })
      },
      dispose() {
        metrics.disposals++
        publish()
      }
    }
  }, [])
  useGraphExtension(engine, factory, { enabled })
  return (
    <section
      id="source-subscription"
      data-renders={renders.current}
      data-count={count}
    >
      <h3>Source subscription</h3>
      <p>
        {count} services. Updating a record keeps this count panel unchanged.
      </p>
      <button
        type="button"
        onClick={() =>
          engine.store.updateNodeData('plan', { note: 'Updated record' })
        }
      >
        Update source record
      </button>
      <button
        type="button"
        disabled={count > 4}
        aria-describedby="source-add-help"
        onClick={() =>
          engine.store.addNode({
            id: 'subscription-extra',
            label: 'Extra service',
            position: { x: 200, y: -100 }
          })
        }
      >
        Add source service
      </button>
      <p id="source-add-help">
        {count > 4
          ? 'Add source service is unavailable: this fixture already has its extra service.'
          : 'This fixture allows one extra source service.'}
      </p>
      <label>
        <input
          type="checkbox"
          checked={enabled}
          onChange={(event) => setEnabled(event.target.checked)}
        />
        Extension enabled
      </label>
    </section>
  )
})
