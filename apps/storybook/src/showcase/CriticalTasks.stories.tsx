import { Example } from '../Example'
import { KitchenPlan } from './CriticalTasks'
import source from './CriticalTasks?raw'

export default {
  title: 'Analysis/Scheduling and decisions',
  id: 'critical-tasks'
}

export const FindCriticalTasks = {
  name: 'See which tasks delay a project',
  render: () => (
    <Example
      title="See which tasks delay a project"
      lead="Red tasks decide the finish date. All others have time to spare."
      hint="Drag the delivery to 15 days and watch the red path move."
      source={source}
    >
      <KitchenPlan />
    </Example>
  )
}
