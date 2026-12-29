import { Example } from '../Example'
import { MoveLines } from './MoveLines'
import source from './MoveLines?raw'

export default {
  title: 'Editing, import and export/Move right-angled lines',
  id: 'move-lines'
}

export const RightAngledLines = {
  name: 'Move parts of a line and keep right angles',
  render: () => (
    <Example
      title="Move parts of a line and keep right angles"
      lead="Drag one straight part of a line, and the parts beside it follow. The line also keeps its right angles when a node moves."
      hint="Select a line and drag a violet bar, or press Tab until a bar has a blue ring and use the arrow keys. Double-click a bar to get the automatic line back. Then drag a node."
      source={source}
      guide="../docs/guides/editing.html"
    >
      <MoveLines />
    </Example>
  )
}
