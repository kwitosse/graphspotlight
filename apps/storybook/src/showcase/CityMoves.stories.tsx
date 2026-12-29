import { Example } from '../Example'
import { CityMoves } from './CityMoves'
import source from './CityMoves?raw'

export default { title: 'Nodes and edges/Flow and width', id: 'chord-diagram' }

export const WhoMovesWhere = {
  name: 'Draw a chord diagram',
  render: () => (
    <Example
      title="Draw a chord diagram"
      lead="Each ribbon links two cities. It is as thick at each end as the number of people who leave there."
      hint="Point at a city to see only its moves."
      guide="../docs/concepts/diagram-layouts.html"
      source={source}
    >
      <CityMoves />
    </Example>
  )
}
