import { Chrome, Source } from './Chrome'
import { inspectOutageView, NetworkOutage } from './recipes/network-outage'
import component from './recipes/network-outage.tsx?raw'
import model from './recipes/network-outage-model.ts?raw'
import styles from './recipes/network-outage.css?raw'

export default {
  title: 'Analysis/What-if',
  id: 'network-outage',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const SimulateOutages = {
  name: 'Reroute a depot trip',
  render: () => (
    <Chrome>
      <NetworkOutage onGraphReady={inspectOutageView} />
      <Source source={component} label="Copy network-outage.tsx" />
      <Source source={model} label="Copy network-outage-model.ts" />
      <Source source={styles} label="Copy network-outage.css" />
    </Chrome>
  )
}
