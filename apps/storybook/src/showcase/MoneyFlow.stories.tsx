import { Example } from '../Example'
import { MoneyFlow } from './MoneyFlow'
import source from './MoneyFlow?raw'

export default { title: 'Nodes and edges/Flow and width', id: 'sankey-diagram' }

export const FollowTheMoney = {
  name: 'Draw a Sankey diagram',
  render: () => (
    <Example
      title="Draw a Sankey diagram"
      lead="Every band is as thick as its share, so the big amounts stand out at once."
      hint="Point at Food to follow its money."
      guide="../docs/concepts/diagram-layouts.html"
      source={source}
    >
      <MoneyFlow />
    </Example>
  )
}
