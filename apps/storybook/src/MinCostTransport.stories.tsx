import { Chrome, Source } from './Chrome'
import { MinCostTransport } from './recipes/min-cost-transport'
import source from './recipes/min-cost-transport?raw'

export default {
  title: 'Explore and filter/Min-cost transport',
  id: 'min-cost-transport'
}

export const PlanShipment = {
  name: 'Plan the lowest-cost shipment',
  render: () => (
    <Chrome navigationAfterContent>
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
