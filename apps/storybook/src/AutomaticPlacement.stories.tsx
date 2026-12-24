import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { PlacedGraph, type Placement } from './recipes/automatic-placement'
import source from './recipes/automatic-placement?raw'
import { mountSavedServices } from './recipes/first-view'
import firstViewSource from './recipes/first-view?raw'
import { SpacedServices } from './recipes/force-spacing'
import spacingSource from './recipes/force-spacing?raw'
import { SavedServices, type FirstView } from './recipes/own-positions'
import savedSource from './recipes/own-positions?raw'
import { mountServices } from './recipes/initial-layout'
import vanillaSource from './recipes/initial-layout?raw'

export default {
  title: 'Getting started/First graph',
  id: 'automatic-placement',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const NodesWithoutPositions = {
  name: 'Arrange nodes without positions',
  render: function ArrangeNodes() {
    const [placement, setPlacement] = useState<Placement>('automatic')
    const [places, setPlaces] = useState(0)
    return (
      <Chrome>
        <h1>Arrange nodes without positions</h1>
        <p>
          The five services have no positions. Let the component arrange them,
          choose a layout, or turn placement off to see why the nodes would
          cover each other.
        </p>
        <div className="catalog-controls">
          <label>
            Placement{' '}
            <select
              value={placement}
              onChange={(event) =>
                setPlacement(event.target.value as Placement)
              }
            >
              <option value="automatic">Automatic</option>
              <option value="layout">Hierarchical layout</option>
              <option value="none">Off (layout is null)</option>
            </select>
          </label>
          <a href="../docs/troubleshooting.html">Fix common problems</a>
        </div>
        <PlacedGraph placement={placement} onPlaced={setPlaces} />
        <p role="status">5 services at {places} different places.</p>
        <Source source={source} />
      </Chrome>
    )
  }
}

export const StartInitialLayout = {
  name: 'Arrange nodes in plain TypeScript',
  render: function ArrangeInTypeScript() {
    const host = useRef<HTMLDivElement>(null)
    const services = useRef<ReturnType<typeof mountServices>>()
    const [places, setPlaces] = useState(1)
    const [payments, setPayments] = useState(false)
    const [opened, setOpened] = useState('')
    useEffect(() => {
      const mounted = mountServices(host.current!, setOpened)
      services.current = mounted
      return () => mounted.dispose()
    }, [])
    return (
      <Chrome>
        <h1>Arrange nodes in plain TypeScript</h1>
        <p>
          Without a component, the services start on top of each other. Arrange
          them once after mounting, then show Payments. It has no position yet,
          so the layout runs again. Double-click a service to open it.
        </p>
        <div className="catalog-controls">
          <button
            type="button"
            data-primary
            onClick={async () => {
              await services.current?.arrange()
              setPlaces(services.current?.places() ?? 1)
            }}
          >
            Arrange services
          </button>
          <label>
            <input
              type="checkbox"
              checked={payments}
              onChange={async (event) => {
                const visible = event.target.checked
                setPayments(visible)
                await services.current?.showPayments(visible)
                setPlaces(services.current?.places() ?? 1)
              }}
            />{' '}
            Show Payments
          </label>
        </div>
        <div
          ref={host}
          role="img"
          aria-label="Service dependencies"
          style={{ width: '100%', height: 300 }}
        />
        <p role="status">
          {payments ? 3 : 2} services at {places} different places.
          {opened && ` Opened ${opened}.`}
        </p>
        <Source source={vanillaSource} />
      </Chrome>
    )
  }
}

export const OwnPositions = {
  name: 'Show nodes with saved positions',
  render: function ShowSavedPositions() {
    const [firstView, setFirstView] = useState<FirstView>('automatic')
    const [visible, setVisible] = useState(0)
    return (
      <Chrome>
        <h1>Show nodes with saved positions</h1>
        <p>
          These services keep their saved positions, which are far away from the
          origin. The component brings them into view when it is first shown. A
          viewport or defaultViewport from your app always wins.
        </p>
        <div className="catalog-controls">
          <label>
            First view{' '}
            <select
              value={firstView}
              onChange={(event) =>
                setFirstView(event.target.value as FirstView)
              }
            >
              <option value="automatic">Automatic</option>
              <option value="always">Always fit</option>
              <option value="never">Never fit</option>
            </select>
          </label>
        </div>
        <SavedServices firstView={firstView} onShown={setVisible} />
        <p role="status">{visible} of 4 services are visible.</p>
        <Source source={savedSource} />
      </Chrome>
    )
  }
}

export const FrameInitialGraph = {
  name: 'Show saved positions in plain TypeScript',
  render: function FrameInTypeScript() {
    const host = useRef<HTMLDivElement>(null)
    const services = useRef<ReturnType<typeof mountSavedServices>>()
    const [waiting, setWaiting] = useState(true)
    useEffect(() => {
      const mounted = mountSavedServices(host.current!, setWaiting)
      services.current = mounted
      return () => mounted.dispose()
    }, [])
    return (
      <Chrome>
        <h1>Show saved positions in plain TypeScript</h1>
        <p>
          The graph starts empty. When the services arrive, the view moves to
          their saved positions once.
        </p>
        <div className="catalog-controls">
          <button
            type="button"
            data-primary
            onClick={() => services.current?.load()}
          >
            Load services
          </button>
        </div>
        <div
          ref={host}
          role="img"
          aria-label="Saved services"
          style={{ width: '100%', height: 300 }}
        />
        <p role="status">
          {waiting ? 'Waiting for services.' : 'The services are in view.'}
        </p>
        <Source source={firstViewSource} />
      </Chrome>
    )
  }
}

export const ForceSpacing = {
  name: 'Leave room for labels in a force layout',
  render: function LeaveRoomForLabels() {
    const [labels, setLabels] = useState(true)
    const [closest, setClosest] = useState(0)
    return (
      <Chrome>
        <h1>Leave room for labels in a force layout</h1>
        <p>
          The default distances suit large graphs. For a small graph with
          labels, use the wider spacing.
        </p>
        <div className="catalog-controls">
          <label>
            <input
              type="checkbox"
              checked={labels}
              onChange={(event) => setLabels(event.target.checked)}
            />{' '}
            Room for labels
          </label>
        </div>
        <SpacedServices
          spacing={labels ? 'labels' : 'compact'}
          onArranged={setClosest}
        />
        <p role="status">
          The closest services are {Math.round(closest)} units apart.
        </p>
        <Source source={spacingSource} />
      </Chrome>
    )
  }
}
