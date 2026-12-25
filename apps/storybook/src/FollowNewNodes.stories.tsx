import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountDeliveries } from './recipes/follow-in-typescript'
import typescriptSource from './recipes/follow-in-typescript?raw'
import { LiveRun } from './recipes/follow-new-nodes'
import source from './recipes/follow-new-nodes?raw'

export default {
  title: 'Getting started/First graph',
  id: 'follow-new-nodes',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const FollowLiveData = {
  name: 'Follow live data',
  render: () => (
    <Chrome>
      <h1>Follow live data</h1>
      <p>
        Start the run. The camera moves along with every new step. Drag the
        background to look around, and the camera stays there until you follow
        the run again.
      </p>
      <LiveRun />
      <Source source={source} />
    </Chrome>
  )
}

export const FollowInTypeScript = {
  name: 'Follow live data in plain TypeScript',
  render: function FollowDeliveries() {
    const host = useRef<HTMLDivElement>(null)
    const deliveries = useRef<ReturnType<typeof mountDeliveries>>()
    const [paused, setPaused] = useState(false)
    useEffect(() => {
      const mounted = mountDeliveries(host.current!, () => setPaused(true))
      deliveries.current = mounted
      return () => mounted.dispose()
    }, [])
    return (
      <Chrome>
        <h1>Follow live data in plain TypeScript</h1>
        <p>
          Add stops until the route leaves the view. The camera moves only as
          far as needed, and stays where you drag it.
        </p>
        <div className="catalog-controls">
          <button
            type="button"
            data-primary
            onClick={() => deliveries.current?.add()}
          >
            Add stop
          </button>
          <button
            type="button"
            disabled={!paused}
            onClick={() => {
              deliveries.current?.follow()
              setPaused(false)
            }}
          >
            Go to the last stop
          </button>
        </div>
        <div
          ref={host}
          role="img"
          aria-label="Delivery route"
          style={{ width: '100%', height: 300 }}
        />
        <p role="status">The camera {paused ? 'stays' : 'follows'}.</p>
        <Source source={typescriptSource} />
      </Chrome>
    )
  }
}
