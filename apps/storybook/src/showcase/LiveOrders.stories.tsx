import { Example } from '../Example'
import { LiveOrders } from './LiveOrders'
import source from './LiveOrders?raw'

export default {
  title: 'Editing, import and export/Record updates',
  id: 'live-orders'
}

export const FollowRecords = {
  name: 'Keep the graph in step with your records',
  render: () => (
    <Example
      title="Keep the graph in step with your records"
      lead="Pass the latest records. New items appear, finished ones leave and the rest stays put."
      hint="Move the time slowly and watch orders leave the kitchen."
      source={source}
      guide="../docs/concepts/data-reconciliation.html"
    >
      <LiveOrders />
    </Example>
  )
}
