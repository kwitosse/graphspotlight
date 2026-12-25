import { Example } from '../Example'
import { FoodHive as Graph } from './FoodHive'
import source from './FoodHive?raw'

export default { title: 'Layouts/Groups and networks', id: 'hive-layout' }

export const WhoEatsWhom = {
  name: 'Compare groups on axes',
  render: () => (
    <Example
      title="Compare groups on axes"
      lead="Plants, plant eaters and hunters each have an axis. The most linked ones are near the middle."
      hint="Hover over the mouse to see its food and its enemies."
      guide="../docs/guides/layouts.html"
      source={source}
    >
      <Graph />
    </Example>
  )
}
