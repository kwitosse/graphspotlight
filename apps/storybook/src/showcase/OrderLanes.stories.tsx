import { Example } from '../Example'
import { OrderLanes as Graph } from './OrderLanes'
import source from './OrderLanes?raw'

export default { title: 'Layouts/Lanes', id: 'swimlane-layout' }

export const FollowAnOrder = {
  name: 'Give each team a lane',
  render: () => (
    <Example
      title="Give each team a lane"
      lead="Every step stands in the lane of the team that does it."
      hint="Follow the arrows and count how often they change lanes."
      guide="../docs/guides/layouts.html"
      source={source}
    >
      <Graph />
    </Example>
  )
}
