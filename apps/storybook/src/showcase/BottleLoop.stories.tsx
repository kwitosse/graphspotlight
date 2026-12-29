import { Example } from '../Example'
import { BottleLoop } from './BottleLoop'
import source from './BottleLoop?raw'

export default { title: 'Nodes and edges/Flow and width', id: 'sankey-loop' }

export const WhereBottlesGo = {
  name: 'Show what flows back in a circle',
  render: () => (
    <Example
      title="Show what flows back in a circle"
      lead="Refill and recycling run back below the picture, so the way forward stays easy to read."
      hint="Point at a band to see how many bottles take it."
      guide="../docs/concepts/diagram-layouts.html"
      source={source}
    >
      <BottleLoop />
    </Example>
  )
}
