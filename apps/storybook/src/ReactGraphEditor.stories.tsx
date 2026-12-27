import { Chrome, Source } from './Chrome'
import { GraphEditor } from './recipes/react-graph-editor'
import source from './recipes/react-graph-editor?raw'

export default {
  title: 'Editing, import and export/Connections',
  id: 'react-graph-editor'
}

export const SmallEditor = {
  name: 'Edit a graph in React',
  render: () => (
    <Chrome>
      <h1>Edit a graph in React</h1>
      <p>
        Drag a step to move it. Hold Shift and drag from one step to another to
        connect them. Delete removes what is selected, Ctrl or Command with C, V
        and D copies it, and every change can be undone.
      </p>
      <GraphEditor />
      <Source source={source} />
    </Chrome>
  )
}
