import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountForcePreview, type PreviewAction } from './recipes/force-preview'
import source from './recipes/force-preview?raw'
import workerSource from './recipes/force-preview-worker?raw'

export default {
  title: 'Layouts/Force',
  id: 'force-preview',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

const controls: [PreviewAction, string][] = [
  ['preview', 'Preview four ticks'],
  ['step', 'Advance four ticks'],
  ['reheat', 'Restart and advance'],
  ['resume', 'Resume for one frame'],
  ['commit', 'Commit preview'],
  ['discard', 'Discard preview'],
  ['test timeout', 'Test a missing worker reply']
]

export const StepAndCommitWorker = {
  name: 'Preview a force layout step by step',
  render: function StepAndCommitWorker() {
    const host = useRef<HTMLDivElement>(null)
    const simulation = useRef<ReturnType<typeof mountForcePreview>>()
    const [result, setResult] = useState<unknown>()
    const [busy, setBusy] = useState(false)
    const [available, setAvailable] = useState(false)
    useEffect(() => {
      if (!host.current) return
      const sample = mountForcePreview(host.current, setResult)
      simulation.current = sample
      return () => {
        simulation.current = undefined
        sample.destroy()
      }
    }, [])
    async function update(action: PreviewAction) {
      setBusy(true)
      try {
        await simulation.current?.update(action)
        setAvailable(['preview', 'step', 'reheat', 'resume'].includes(action))
      } finally {
        setBusy(false)
      }
    }
    return (
      <Chrome>
        <h1>Preview a force layout step by step</h1>
        <p>
          Run the simulation in a worker one step at a time. The drawn node
          moves while its stored position stays, until you commit or discard the
          preview. You can also drop a worker reply to test the cleanup.
        </p>
        <div className="catalog-controls">
          {controls.map(([action, label]) => (
            <button
              key={action}
              type="button"
              disabled={
                busy ||
                (!available &&
                  ['step', 'reheat', 'resume', 'commit', 'discard'].includes(
                    action
                  ))
              }
              onClick={() => void update(action)}
            >
              {label}
            </button>
          ))}
        </div>
        <div
          ref={host}
          className="catalog-preview catalog-canvas"
          role="region"
          aria-label="Force simulation graph"
        />
        <pre role="status" tabIndex={0}>
          {JSON.stringify(result, null, 2)}
        </pre>
        <Source source={source} />
        <Source source={workerSource} label="Worker module" />
      </Chrome>
    )
  }
}
