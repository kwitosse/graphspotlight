import { Example } from '../Example'
import { ShapeKinds } from './ShapeKinds'
import source from './ShapeKinds?raw'

export default { title: 'Nodes and edges/Shapes and styles', id: 'shape-kinds' }

export const ReadRecipe = {
  name: 'Give each kind of node a shape',
  render: () => (
    <Example
      title="Give each kind of node a shape"
      lead="Readers tell the kinds apart at once, even when they cannot see colors."
      hint="Turn off the colors. The recipe still reads well."
      source={source}
    >
      <ShapeKinds />
    </Example>
  )
}
