import { Chrome, Source } from './Chrome'
import { RelayBridgeExplorer } from './recipes/hidden-relay-bridges'
import source from './recipes/hidden-relay-bridges?raw'

export default {
  title: 'Explore and filter/Hidden relay bridges',
  id: 'hidden-relay-bridges'
}
export const TraceOriginalTransfers = {
  name: 'Trace a hidden relay',
  render: () => (
    <Chrome>
      <RelayBridgeExplorer />
      <p>
        <a href="../docs/guides/hidden-relay-bridges.html" target="_top">
          Filter scope and evidence limits
        </a>
      </p>
      <Source source={source} />
    </Chrome>
  )
}
