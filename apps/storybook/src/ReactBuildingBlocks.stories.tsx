import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountSiteMap } from './recipes/collapse-layers'
import layersSource from './recipes/collapse-layers?raw'
import { OrgChart } from './recipes/collapsible-tree'
import treeSource from './recipes/collapsible-tree?raw'
import { BillOfMaterials, StoreFloors } from './recipes/controlled-tree'
import controlledSource from './recipes/controlled-tree?raw'
import { CityMap } from './recipes/custom-controls'
import customSource from './recipes/custom-controls?raw'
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

export const CustomizeControls = {
  name: 'Adapt the controls and the minimap',
  render: () => (
    <Chrome>
      <h1>Adapt the controls and the minimap</h1>
      <p>
        Translate the names, choose a corner, add your own button, or place the
        parts next to the graph.
      </p>
      <CityMap />
      <Source source={customSource} />
    </Chrome>
  )
}

export const OwnButtons = {
  name: 'Open and close from your own app',
  render: () => (
    <Chrome>
      <h1>Open and close from your own app</h1>
      <p>
        Keep the closed branches in your state and change them from a button
        outside the graph.
      </p>
      <BillOfMaterials />
      <p>Click the closed floor to open it.</p>
      <StoreFloors />
      <Source source={controlledSource} />
    </Chrome>
  )
}

export const WithoutReact = {
  name: 'Open and close without React',
  render: function WithoutReact() {
    const host = useRef<HTMLDivElement>(null)
    const overview = useRef<HTMLDivElement>(null)
    const [branches, setBranches] = useState('')
    useEffect(
      () => mountSiteMap(host.current!, overview.current!, setBranches),
      []
    )
    return (
      <Chrome>
        <h1>Open and close without React</h1>
        <p>
          The engine has the same buttons as layers. Your code decides what a
          click changes.
        </p>
        <div
          ref={host}
          role="group"
          aria-label="Site map"
          style={{ position: 'relative', height: 360 }}
        />
        <div ref={overview} style={{ width: 200, border: '1px solid' }} />
        <output aria-label="Branches">{branches}</output>
        <Source source={layersSource} />
      </Chrome>
    )
  }
}
