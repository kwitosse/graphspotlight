import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  initialCut,
  leafIds,
  maxCut,
  mountDendrogramDistance,
  type DistanceReadout
} from './recipes/dendrogram-distance'
import source from './recipes/dendrogram-distance?raw'

export default {
  title: 'Analysis/Communities and ranking',
  id: 'dendrogram-distance',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const ReadTheDistanceCut = {
  name: 'Group nodes with a dendrogram',
  render: function ReadTheDistanceCut() {
    const surface = useRef<HTMLDivElement>(null)
    const recipe = useRef<ReturnType<typeof mountDendrogramDistance>>()
    const [view, setView] = useState<DistanceReadout>()
    const [error, setError] = useState('')
    useEffect(() => {
      if (!surface.current) return
      const mounted = mountDendrogramDistance(surface.current, setView)
      recipe.current = mounted
      void mounted.ready.catch((failure: unknown) => {
        if (recipe.current === mounted) setError(String(failure))
      })
      return () => {
        recipe.current = undefined
        mounted.destroy()
      }
    }, [])

    function download() {
      const svg = recipe.current?.svg()
      if (!svg) return
      const link = document.createElement('a')
      link.href = svg.dataUrl
      link.download = 'dendrogram-distance.svg'
      link.click()
    }

    return (
      <Chrome>
        <h1>Group nodes with a dendrogram</h1>
        <p>
          Move the cut line to decide how similar services must be to share a
          group. Select a service to see which others belong to it.
        </p>
        <div className="catalog-controls">
          <label>
            Cut distance{' '}
            <input
              type="range"
              min={0}
              max={maxCut}
              step={1}
              disabled={!view}
              value={view?.cut ?? initialCut}
              onChange={(event) =>
                recipe.current?.setCut(Number(event.target.value))
              }
            />
          </label>
          <label>
            Selected service{' '}
            <select
              disabled={!view}
              value={view?.selected ?? 'a'}
              onChange={(event) => {
                const id = leafIds.find((leaf) => leaf === event.target.value)
                if (id) recipe.current?.select(id)
              }}
            >
              {leafIds.map((id) => {
                const leaf = view?.leaves.find((entry) => entry.id === id)
                return (
                  <option
                    key={id}
                    value={id}
                    data-x={leaf?.point.x}
                    data-y={leaf?.point.y}
                  >
                    {id.toUpperCase()}
                  </option>
                )
              })}
            </select>
          </label>
          <button type="button" disabled={!view} onClick={download}>
            Download diagram SVG
          </button>
        </div>
        <div
          ref={surface}
          role="region"
          aria-label="Service dendrogram"
          className="catalog-preview catalog-canvas"
        />
        <p role="status" aria-label="Distance cut result">
          {error ||
            (view
              ? `Cut ${view.cut}. Group containing ${view.selected.toUpperCase()}: ${view.group
                  .map((leaf) => leaf.toUpperCase())
                  .join(', ')}.`
              : 'Preparing the diagram…')}
        </p>
        {view && (
          <ul aria-label="Groups at the cut">
            {view.groups.map((group) => (
              <li key={group[0]}>
                {group.map((leaf) => leaf.toUpperCase()).join(', ')}
              </li>
            ))}
          </ul>
        )}
        <Source source={source} />
      </Chrome>
    )
  }
}
