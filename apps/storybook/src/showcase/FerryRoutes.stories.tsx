import { Example } from '../Example'
import { FerryRoutes } from './FerryRoutes'
import source from './FerryRoutes?raw'

export default {
  title: 'Nodes and edges/Edge badges and disabled nodes',
  id: 'ferry-routes'
}

export const MarkAndTurnOff = {
  name: 'Mark lines and turn nodes off',
  render: () => (
    <Example
      title="Mark lines and turn nodes off"
      lead="Badges on the lines show the free seats of each ferry. Islands without a free bed are faded and cannot be chosen."
      hint="Click Borkum, then turn the check box off and click it again. The arrow keys skip Borkum too."
      source={source}
      guide="../docs/guides/styling.html"
    >
      <FerryRoutes />
    </Example>
  )
}
