import { Example } from '../Example'
import { SeatingPlan } from './SeatingPlan'
import source from './SeatingPlan?raw'

export default {
  title: 'Editing, import and export/Copy, paste and undo',
  id: 'seating-plan'
}

export const PlaceTemplates = {
  name: 'Place ready-made groups with a click',
  render: () => (
    <Example
      title="Place ready-made groups with a click"
      lead="Keep a small library of templates and drop whole groups of nodes where they belong."
      hint="Click any free spot to set another table there."
      source={source}
      guide="../docs/guides/editing.html"
    >
      <SeatingPlan />
    </Example>
  )
}
