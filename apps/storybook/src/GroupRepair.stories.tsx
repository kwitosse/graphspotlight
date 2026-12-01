import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountGroupRepair, type RepairAction } from './recipes/group-repair'
import source from './recipes/group-repair?raw'

export default {
  title: 'Arrange and present/Repair local groups',
  id: 'group-repair'
}

const actions: [RepairAction, string][] = [
  ['open', 'Open billing group'],
  ['close', 'Collapse billing group'],
  ['cancel', 'Cancel a queued opening'],
  ['repair', 'Grow the billing card and repair'],
  ['route', 'Repair routes and labels'],
  ['reduce', 'Compare topology reductions']
]

export const RepairMeasuredGroup = {
  name: 'Repair a measured group without moving its fixed card',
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
        <h1>Repair a measured group without moving its fixed card</h1>
        <p>
          Open the billing group and increase the size of its API card. Only the
          released worker can move. Inspect source provenance or repair the
          visible routes and labels separately.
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
