import { Chrome, Source } from './Chrome'
import { PreparedPlacement } from './recipes/prepared-placement-react'
import { placementTitle } from './recipes/prepared-subgraph-placement'
import model from './recipes/prepared-subgraph-placement?raw'
import vanilla from './recipes/prepared-placement-view?raw'
import react from './recipes/prepared-placement-react?raw'

export default {
  title: 'Editing, import and export/Clipboard and undo',
  id: 'prepared-subgraph-placement',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const PlaceRelayKit = {
  name: 'Insert a prepared group of nodes',
  render: () => (
    <Chrome>
      <h1>{placementTitle}</h1>
      <p>
        Place a kit with three nodes and two links. The dashed preview shows
        where it will go. The existing nodes and the focus stay as they are.
      </p>
      <PreparedPlacement />
      <Source source={model} label="prepared-subgraph-placement.ts" />
      <Source source={vanilla} label="prepared-placement-view.ts" />
      <Source source={react} label="prepared-placement-react.tsx" />
    </Chrome>
  )
}
