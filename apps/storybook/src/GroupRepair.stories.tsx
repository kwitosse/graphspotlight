import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountGroupRepair, type RepairAction } from './recipes/group-repair'
import source from './recipes/group-repair?raw'

export default {
  title: 'Groups/Templates and layout',
  id: 'group-repair',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

const actions: [RepairAction, string][] = [
  ['open', 'Open billing group'],
  ['close', 'Collapse billing group'],
  ['cancel', 'Cancel a queued opening'],
  ['repair', 'Grow the billing card and repair'],
  ['route', 'Repair routes and labels'],
  ['reduce', 'Compare simplified routes']
]

export const RepairMeasuredGroup = {
  name: 'Make room when a card in a group grows',
  render: function RepairMeasuredGroup() {
    const host = useRef<HTMLDivElement>(null)
    const inspector = useRef<ReturnType<typeof mountGroupRepair>>()
    const [busy, setBusy] = useState(false)
    const [readout, publish] = useState<unknown>()
    useEffect(() => {
      if (!host.current) return
      const mounted = mountGroupRepair(host.current, publish)
      inspector.current = mounted
      return () => {
        inspector.current = undefined
        mounted.close()
      }
    }, [])
    async function run(action: RepairAction) {
      setBusy(true)
      try {
        await inspector.current?.run(action)
      } catch (error) {
        publish({
          action,
          error: error instanceof Error ? error.message : String(error)
        })
      } finally {
        setBusy(false)
      }
    }
    return (
      <Chrome>
        <h1>Make room when a card in a group grows</h1>
        <p>
          Open the billing group and make its API card bigger. Only the worker
          card moves to make room. Then repair the edges and labels separately.
        </p>
        <div className="catalog-controls">
          {actions.map(([action, label]) => (
            <button
              key={action}
              type="button"
              disabled={busy}
              onClick={() => void run(action)}
            >
              {label}
            </button>
          ))}
        </div>
        <div
          ref={host}
          className="catalog-preview catalog-canvas"
          role="region"
          aria-label="Local billing group"
        />
        <pre role="status" tabIndex={0}>
          {JSON.stringify(readout, null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
