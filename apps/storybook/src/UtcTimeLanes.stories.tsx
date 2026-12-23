import { useEffect, useRef } from 'react'
import { Chrome, Source } from './Chrome'
import { mountUtcTimeLanes } from './recipes/utc-time-lanes'
import source from './recipes/utc-time-lanes?raw'
import styles from './recipes/utc-time-lanes.css?raw'

export default {
  title: 'Layouts/Lanes',
  id: 'utc-time-lanes',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const ExploreDependencies = {
  name: 'Place dependencies on a time axis',
  render: function ExploreDependencies() {
    const host = useRef<HTMLDivElement>(null)
    useEffect(() => {
      if (host.current) return mountUtcTimeLanes(host.current)
    }, [])
    return (
      <Chrome>
        <h1>Place dependencies on a time axis</h1>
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
