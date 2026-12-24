import { Example } from '../Example'
import { LanguageFamily } from './NoPositions'
import source from './NoPositions?raw'

export default { title: 'Getting started/First graph', id: 'no-positions' }

export const DrawWithoutPositions = {
  name: 'Draw a graph without positions',
  render: () => (
    <Example
      title="Draw a graph without positions"
      lead="List what is connected. The graph finds a good place for every node by itself."
      hint="Turn on Add the Slavic languages and watch five more nodes find their place."
      source={source}
      guide="../docs/guides/layouts.html"
    >
      <LanguageFamily />
    </Example>
  )
}
