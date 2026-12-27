import { Example } from '../Example'
import { PizzaNight } from './PizzaNight'
import source from './PizzaNight?raw'

export default { title: 'Groups/Nested groups', id: 'pizza-night' }

export const TurnAndMove = {
  name: 'Turn a group and move it by its box',
  render: () => (
    <Example
      title="Turn a group and move it by its box"
      lead="The evening runs from left to right, and the kitchen from top to bottom. Every box moves with everything in it."
      hint="Drag the background of the Kitchen box, then press Undo."
      source={source}
      guide="../docs/concepts/nested-groups.html"
    >
      <PizzaNight />
    </Example>
  )
}
