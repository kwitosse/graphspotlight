import { useEffect, useRef } from 'react'
import { Chrome, Source } from './Chrome'
import { ServiceExplorer } from './recipes/hover-and-wheel'
import { mountHoverAdapter } from './recipes/hover-adapter'
import adapterSource from './recipes/hover-adapter?raw'
import { LayoutChanges } from './recipes/layout-changes'
import layoutSource from './recipes/layout-changes?raw'
import source from './recipes/hover-and-wheel?raw'

export default {
  title: 'Interaction and filtering/Selection and input',
  id: 'hover-and-wheel',
  // Technical checks: direct links work, the sidebar shows the simpler hover-card.
  tags: ['!dev']
}

export const HoverAndWheel = {
  name: 'Tooltip, neighbors and mouse wheel in React',
  render: () => (
    <Chrome>
      <h1>Tooltip, neighbors and mouse wheel in React</h1>
      <p>
        Point at a service to see its details and its direct neighbors, or
        highlight the neighbors of the service you click. Choose what the mouse
        wheel does. Pinching or Ctrl with the wheel always zooms.
      </p>
      <ServiceExplorer />
      <Source source={source} />
    </Chrome>
  )
}

export const HoverAdapter = {
  name: 'Hover feedback with your own event handling',
  render: function HoverAdapter() {
    const host = useRef<HTMLDivElement>(null)
    const caption = useRef<HTMLParagraphElement>(null)
    const adapter = useRef<ReturnType<typeof mountHoverAdapter>>()
    useEffect(() => {
      if (!host.current || !caption.current) return
      const mounted = mountHoverAdapter(host.current, caption.current)
      adapter.current = mounted
      return () => mounted.destroy()
    }, [])
    return (
      <Chrome>
        <h1>Hover feedback with your own event handling</h1>
        <p>
          Point at a service to highlight its neighbors and read its name below
          the graph. The mouse wheel moves the graph. Changing the background
          keeps zoom and positions.
        </p>
        <label>
          <input
            type="checkbox"
            onChange={(event) => adapter.current?.setDark(event.target.checked)}
          />{' '}
          Dark background
        </label>{' '}
        <label>
          <input
            type="checkbox"
            onChange={(event) => adapter.current?.setGrid(event.target.checked)}
          />{' '}
          Arrange in a grid
        </label>{' '}
        <button type="button" onClick={() => adapter.current?.moveRight()}>
          Move right
        </button>{' '}
        <button type="button" onClick={() => adapter.current?.showOrders()}>
          Center Orders
        </button>
        <div
          className="catalog-preview catalog-canvas"
          ref={host}
          role="region"
          aria-label="Service graph"
          tabIndex={0}
        />
        <p ref={caption} role="status" />
        <Source source={adapterSource} />
      </Chrome>
    )
  }
}

export const WhenLayoutsRunAgain = {
  name: 'When a layout runs again',
  render: () => (
    <Chrome>
      <h1>When a layout runs again</h1>
      <p>
        Each layout is created twice. With the same options, a graph in React or
        Vue keeps its arrangement. A layout with a function always runs again.
      </p>
      <LayoutChanges />
      <Source source={layoutSource} />
    </Chrome>
  )
}
