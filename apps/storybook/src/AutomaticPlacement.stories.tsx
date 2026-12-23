import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { PlacedGraph, type Placement } from './recipes/automatic-placement'
import source from './recipes/automatic-placement?raw'
import { mountServices } from './recipes/initial-layout'
import vanillaSource from './recipes/initial-layout?raw'

export default {
  title: 'Getting started/First graph',
  id: 'automatic-placement'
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
