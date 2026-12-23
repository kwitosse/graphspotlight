import { Chrome, Source } from './Chrome'
import { RelayBridgeExplorer } from './recipes/hidden-relay-bridges'
import source from './recipes/hidden-relay-bridges?raw'

export default {
  title: 'Interaction and filtering/Filters',
  id: 'hidden-relay-bridges',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}
export const TraceOriginalTransfers = {
  name: 'Keep connections through hidden nodes',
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
