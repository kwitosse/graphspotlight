import { Example } from '../Example'
import { InsertStep } from './InsertStep'
import source from './InsertStep?raw'

export default {
  title: 'Editing, import and export/Connections',
  id: 'insert-step'
}

export const DropOnConnection = {
  name: 'Drop a node onto a connection',
  render: () => (
    <Example
      title="Drop a node onto a connection"
      lead="Insert a step into a finished flow. The line splits and reconnects itself."
      hint="Drag “Let it rest” onto the line between “Mix dough” and “Shape loaf”."
      source={source}
      guide="../docs/guides/editing.html"
    >
      <InsertStep />
    </Example>
  )
}
