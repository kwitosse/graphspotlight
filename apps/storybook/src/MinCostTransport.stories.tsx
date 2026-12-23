import { Chrome, Source } from './Chrome'
import { MinCostTransport } from './recipes/min-cost-transport'
import source from './recipes/min-cost-transport?raw'

export default {
  title: 'Analysis/Network flow',
  id: 'min-cost-transport',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const PlanShipment = {
  name: 'Plan the lowest-cost shipment',
  render: () => (
    <Chrome>
      <MinCostTransport />
      <p>
        <a href="../docs/guides/min-cost-transport.html" target="_top">
          Pilot method and limits
        </a>
      </p>
      <Source source={source} />
    </Chrome>
  )
}
