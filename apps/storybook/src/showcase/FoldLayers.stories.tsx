import { Example } from '../Example'
import { FoldLayers } from './FoldLayers'
import source from './FoldLayers?raw'

export default { title: 'Layouts/Layers', id: 'fold-layers' }

export const FitLongShapes = {
  name: 'Fold a long chain into rows',
  render: () => (
    <Example
      title="Fold a long chain into rows"
      lead="Long chains continue in the next row, and many small nodes around one step form a block."
      hint="Turn both options off to see the same graph in one long line."
      source={source}
      guide="../docs/guides/layouts.html#long-chains-and-many-leaves"
    >
      <FoldLayers />
    </Example>
  )
}
