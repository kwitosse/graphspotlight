import { Example } from '../Example'
import { SchoolTrip } from './SchoolTrip'
import source from './SchoolTrip?raw'

export default { title: 'Groups/Nested groups', id: 'school-trip' }

export const ConnectToAGroup = {
  name: 'Connect an edge to a group',
  render: () => (
    <Example
      title="Connect an edge to a group"
      lead="The whole class gets on the bus, and the bus drives to the museum. These arrows end at the box and not at one of the nodes in it."
      hint="Close the class with its minus button. Its arrows then end at the closed node."
      source={source}
      guide="../docs/concepts/nested-groups.html"
    >
      <SchoolTrip />
    </Example>
  )
}
