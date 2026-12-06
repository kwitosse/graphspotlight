import { useEffect, useRef } from 'react'
import { Chrome, Source } from './Chrome'
import { mountUtcTimeLanes } from './recipes/utc-time-lanes'
import source from './recipes/utc-time-lanes?raw'
import styles from './recipes/utc-time-lanes.css?raw'

export default { title: 'Layout/UTC time lanes', id: 'utc-time-lanes' }

export const ExploreDependencies = {
  name: 'Explore dependencies on a fixed UTC axis',
  render: function ExploreDependencies() {
    const host = useRef<HTMLDivElement>(null)
    useEffect(() => {
      if (host.current) return mountUtcTimeLanes(host.current)
    }, [])
    return (
      <Chrome>
        <h1>Explore dependencies on a fixed UTC axis</h1>
        <p>
          Scroll to see both days. Filter a day to see which dependencies stay
          visible, or select one in the graph or the list.
        </p>
        <div ref={host} />
        <Source source={source} />
        <Source source={styles} label="Copy time-lane styles" />
      </Chrome>
    )
  }
}
