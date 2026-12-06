import { Chrome, Source } from './Chrome'
import { PreparedPlacement } from './recipes/prepared-placement-react'
import { placementTitle } from './recipes/prepared-subgraph-placement'
import model from './recipes/prepared-subgraph-placement?raw'
import vanilla from './recipes/prepared-placement-view?raw'
import react from './recipes/prepared-placement-react?raw'

export default {
  title: 'Edit graphs/Prepared subgraph placement',
  id: 'prepared-subgraph-placement'
}

export const PlaceRelayKit = {
  name: 'Place a prepared subgraph with a preview',
  render: () => (
    <Chrome>
      <h1>{placementTitle}</h1>
      <p>
        Place a local relay kit with three nodes and two links. The dashed
        preview shows the proposed anchor and geometry while the live graph
        keeps its existing nodes and focus.
      </p>
      <PreparedPlacement />
      <Source source={model} label="prepared-subgraph-placement.ts" />
      <Source source={vanilla} label="prepared-placement-view.ts" />
      <Source source={react} label="prepared-placement-react.tsx" />
    </Chrome>
  )
}
