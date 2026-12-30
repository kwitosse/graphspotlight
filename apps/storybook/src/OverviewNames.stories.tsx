import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import { mountPodcast } from './recipes/cluster-names'
import { mountCrowdedNodes } from './recipes/crowded-nodes'
import crowdSource from './recipes/crowded-nodes?raw'
import clusterSource from './recipes/cluster-names?raw'
import {
  mountOverviewNames,
  type OverviewControls
} from './recipes/overview-names'
import source from './recipes/overview-names?raw'

export default {
  title: 'Nodes and edges/Labels',
  id: 'overview-names'
}

export const ImportantFirst = {
  name: 'Show important names in an overview',
  render: function OverviewNames() {
    const surface = useRef<HTMLDivElement>(null)
    const demo = useRef<ReturnType<typeof mountOverviewNames> | null>(null)
    const [controls, setControls] = useState<OverviewControls>({
      incidentsFirst: true,
      minSize: 4
    })
    const latest = useRef(controls)
    const [names, setNames] = useState<readonly string[]>([])

    useEffect(() => {
      if (!surface.current) return
      const mounted = mountOverviewNames(surface.current, latest.current)
      demo.current = mounted
      setNames(mounted.names())
      return () => {
        mounted.destroy()
        demo.current = null
      }
    }, [])
    useEffect(() => {
      latest.current = controls
      if (!demo.current) return
      demo.current.show(controls)
      setNames(demo.current.names())
    }, [controls])

    return (
      <Chrome>
        <h1>Show important names in an overview</h1>
        <p>
          With 1,000 services in view, only a few names have room. Large nodes
          come first, unless a style rule gives other names a higher priority.
        </p>
        <div className="catalog-controls">
          <label>
            <input
              type="checkbox"
              checked={controls.incidentsFirst}
              onChange={(event) =>
                setControls({
                  ...controls,
                  incidentsFirst: event.currentTarget.checked
                })
              }
            />{' '}
            Incidents first
          </label>
          <label>
            Smallest node{' '}
            <input
              type="range"
              min={0}
              max={10}
              value={controls.minSize}
              onChange={(event) =>
                setControls({
                  ...controls,
                  minSize: event.currentTarget.valueAsNumber
                })
              }
            />{' '}
            {controls.minSize} px
          </label>
        </div>
        <div
          ref={surface}
          className="catalog-preview catalog-canvas"
          role="region"
          aria-label="Services"
        />
        <p role="status" aria-label="Names in view">
          {names.join(', ')}
        </p>
        <Source source={source} />
      </Chrome>
    )
  }
}

export const ClusterNames = {
  name: 'Name whole clusters in an overview',
  render: function ClusterNames() {
    const surface = useRef<HTMLDivElement>(null)
    const demo = useRef<ReturnType<typeof mountPodcast>>()
    const [zoom, setZoom] = useState(0)
    useEffect(() => {
      if (!surface.current) return
      const mounted = mountPodcast(surface.current, setZoom)
      demo.current = mounted
      return () => mounted.destroy()
    }, [])
    return (
      <Chrome>
        <h1>Name whole clusters in an overview</h1>
        <p>
          From far away, one large name per topic says more than many small
          ones. When you zoom in, the large names fade out and the names of the
          episodes take over. The podcast is invented.
        </p>
        <div className="catalog-controls">
          <button type="button" onClick={() => demo.current?.closeUp()}>
            Zoom in on Space
          </button>
          <button type="button" onClick={() => demo.current?.overview()}>
            Show all topics
          </button>
          <output aria-label="Zoom">{Math.round(zoom * 100)}%</output>
        </div>
        <div
          ref={surface}
          className="catalog-preview catalog-canvas"
          role="region"
          aria-label="Podcast episodes by topic"
        />
        <Source source={clusterSource} />
      </Chrome>
    )
  }
}

export const CrowdedNodes = {
  name: 'Zoom into a crowd of nodes',
  render: function CrowdedNodes() {
    const surface = useRef<HTMLDivElement>(null)
    const demo = useRef<ReturnType<typeof mountCrowdedNodes>>()
    const [limited, setLimited] = useState(true)
    useEffect(() => {
      if (!surface.current) return
      const mounted = mountCrowdedNodes(surface.current, 24)
      mounted.closeUp()
      demo.current = mounted
      return () => mounted.destroy()
    }, [])
    return (
      <Chrome>
        <h1>Zoom into a crowd of nodes</h1>
        <p>
          With a largest size, nodes stop growing at some point. Zooming in then
          only adds space, so nodes that cover each other come apart. The survey
          is invented.
        </p>
        <div className="catalog-controls">
          <label>
            <input
              type="checkbox"
              checked={limited}
              onChange={(event) => {
                setLimited(event.currentTarget.checked)
                demo.current?.limit(
                  event.currentTarget.checked ? 24 : undefined
                )
              }}
            />{' '}
            At most 24 px
          </label>
          <button type="button" onClick={() => demo.current?.closeUp()}>
            Zoom in on Price
          </button>
          <button type="button" onClick={() => demo.current?.overview()}>
            Show all answers
          </button>
        </div>
        <div
          ref={surface}
          className="catalog-preview catalog-canvas"
          role="region"
          aria-label="Survey answers"
        />
        <Source source={crowdSource} />
      </Chrome>
    )
  }
}
