import { Example } from '../Example'
import { SpaceProbes } from './LabelRoom'
import source from './LabelRoom?raw'

export default { title: 'Getting started/First graph', id: 'label-room' }

export const LeaveRoomForLabels = {
  name: 'Leave room for labels',
  render: () => (
    <Example
      title="Leave room for labels"
      lead="Names stay readable because the layout keeps nodes further apart."
      hint="Turn off Leave room for labels and see the names crowd together."
      source={source}
    >
      <SpaceProbes />
    </Example>
  )
}
