import { Chrome, Source } from './Chrome'
import { OrgChart } from './recipes/collapsible-tree'
import treeSource from './recipes/collapsible-tree?raw'
import { ServiceMapWithControls } from './recipes/graph-controls'
import controlsSource from './recipes/graph-controls?raw'
import { GroupedServices } from './recipes/graph-groups'
import groupsSource from './recipes/graph-groups?raw'

export default {
  title: 'Getting started/React building blocks',
  id: 'react-building-blocks'
}

export const ControlsAndMinimap = {
  name: 'Add zoom buttons and a minimap',
  render: () => (
    <Chrome>
      <h1>Add zoom buttons and a minimap</h1>
      <p>
        Put the parts you need inside <code>Graph</code>. Drag in the overview
        to move through the graph.
      </p>
      <ServiceMapWithControls />
      <Source source={controlsSource} />
    </Chrome>
  )
}

export const Groups = {
  name: 'Group nodes in React',
  render: () => (
    <Chrome>
      <h1>Group nodes in React</h1>
      <p>
        Close a group with the button on its border. It becomes one node that
        shows how many it contains.
      </p>
      <GroupedServices />
      <Source source={groupsSource} />
    </Chrome>
  )
}

export const CollapsibleTree = {
  name: 'Open and close a tree',
  render: () => (
    <Chrome>
      <h1>Open and close a tree</h1>
      <p>
        Every person with a team has a button. The chart closes the gap, and the
        person you pressed stays in place.
      </p>
      <OrgChart />
      <Source source={treeSource} />
    </Chrome>
  )
}
