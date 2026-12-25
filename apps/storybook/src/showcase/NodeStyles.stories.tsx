import { Example } from '../Example'
import { NodeStyles } from './NodeStyles'
import source from './NodeStyles?raw'

export default { title: 'Nodes and edges/Shapes and styles', id: 'node-styles' }

export const PickNodeStyle = {
  name: 'Pick a finished node style',
  render: () => (
    <Example
      title="Pick a finished node style"
      lead="Fifteen styles for cards, charts and people. Your data fills them in."
      hint="Click a style to see the name of its function."
      source={source}
    >
      <NodeStyles />
    </Example>
  )
}
