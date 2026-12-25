import { Example } from '../Example'
import { ChocolateSnake as Graph } from './ChocolateSnake'
import source from './ChocolateSnake?raw'

export default { title: 'Layouts/Lines and grids', id: 'snake-layout' }

export const MakeChocolate = {
  name: 'Fold a long process into rows',
  render: () => (
    <Example
      title="Fold a long process into rows"
      lead="Sixteen steps from the cocoa pod to the chocolate bar, readable without scrolling."
      hint="Click a step to see where it happens."
      guide="../docs/guides/layouts.html"
      source={source}
    >
      <Graph />
    </Example>
  )
}
