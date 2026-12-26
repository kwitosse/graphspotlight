import { Example } from '../Example'
import { EdgeStyles } from './EdgeStyles'
import source from './EdgeStyles?raw'

export default { title: 'Nodes and edges/Shapes and styles', id: 'line-styles' }

export const PickLineStyle = {
  name: 'Pick a finished line style',
  render: () => (
    <Example
      title="Pick a finished line style"
      lead="Eleven styles for direction, progress and mood. Some of them move."
      hint="Click a line to see the name of its function."
      source={source}
    >
      <EdgeStyles />
    </Example>
  )
}
