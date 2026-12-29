import { Example } from '../Example'
import { CafePlan } from './CafePlan'
import source from './CafePlan?raw'

export default {
  title: 'Editing, import and export/Change lanes and tables',
  id: 'lane-editing'
}

export const PlanACafe = {
  name: 'Change the rows and columns of a table',
  render: () => (
    <Example
      title="Change the rows and columns of a table"
      lead="Plan a new café. Move, resize, rename, add and remove teams and months."
      hint="Drag the title Guests to the top. Then drag Paint walls into another month."
      source={source}
      guide="../docs/guides/lane-tables.html"
    >
      <CafePlan />
    </Example>
  )
}
