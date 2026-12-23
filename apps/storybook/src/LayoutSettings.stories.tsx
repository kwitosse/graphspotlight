import { useState } from 'react'
import { Chrome, Source } from './Chrome'
import { configureLayout, type LayoutSetting } from './recipes/layout-settings'
import source from './recipes/layout-settings?raw'

export default {
  title: 'Layouts/Choosing a layout',
  id: 'layout-settings',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

const examples: Record<LayoutSetting, string> = {
  grid: 'Grid',
  circular: 'Circular',
  hierarchical: 'Hierarchical',
  tree: 'Rooted tree',
  radial: 'Radial traversal',
  concentric: 'Concentric metrics',
  dag: 'Constrained DAG'
}

export const CompareArrangements = {
  name: 'Compare layout settings',
  render: function LayoutSettings() {
    const [setting, setSetting] = useState<LayoutSetting>('grid')
    const [expanded, setExpanded] = useState(false)
    const [separate, setSeparate] = useState(false)
    const [budget, setBudget] = useState(false)
    const [conflict, setConflict] = useState(false)
    const { result, report, edges } = configureLayout(
      setting,
      expanded,
      separate,
      budget,
      conflict
    )
    const positions = new Map(
      result?.positions.map(({ key, position }) => [key, position])
    )
    const bounds = result?.bounds
    return (
      <Chrome>
        <h1>Compare layout settings</h1>
        <p>
          Change the layout settings for one service graph and see which
          positions move, which stay and why.
        </p>
        <div className="catalog-controls">
          <label>
            Arrangement{' '}
            <select
              value={setting}
              onChange={(event) =>
                setSetting(event.target.value as LayoutSetting)
              }
            >
              {Object.entries(examples).map(([id, title]) => (
                <option key={id} value={id}>
                  {title}
                </option>
              ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={expanded}
              onChange={(event) => setExpanded(event.target.checked)}
            />{' '}
            Use expanded arrangement settings
          </label>
          <label>
            <input
              type="checkbox"
              checked={separate}
              onChange={(event) => setSeparate(event.target.checked)}
            />{' '}
            Pack disconnected components
          </label>
          {setting === 'dag' && (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={budget}
                  onChange={(event) => setBudget(event.target.checked)}
                />
                Require an insufficient rank budget
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={conflict}
                  onChange={(event) => setConflict(event.target.checked)}
                />
                Request conflicting ranks for Orders
              </label>
            </>
          )}
        </div>
        {bounds && (
          <svg
            role="img"
            aria-label="Computed service arrangement"
            className="catalog-preview"
            style={{ width: '100%', height: '280px' }}
            viewBox={[
              bounds.minX - 65,
              bounds.minY - 55,
              bounds.maxX - bounds.minX + 130,
              bounds.maxY - bounds.minY + 110
            ].join(' ')}
          >
            {edges.map(({ id, sourceKey, targetKey }) => {
              const from = positions.get(sourceKey)
              const to = positions.get(targetKey)
              return (
                from &&
                to && (
                  <line
                    key={id}
                    x1={from.x}
                    y1={from.y}
                    x2={to.x}
                    y2={to.y}
                    stroke="#817ba7"
                    strokeWidth="2"
                  />
                )
              )
            })}
            {result.positions.map(({ key, position }) => (
              <g key={key} transform={`translate(${position.x} ${position.y})`}>
                <circle r="8" fill="#6255bc" />
                <text
                  textAnchor="middle"
                  y="24"
                  fill="currentColor"
                  fontSize="13"
                >
                  {key}
                </text>
              </g>
            ))}
          </svg>
        )}
        <pre role="status" tabIndex={0}>
          {JSON.stringify({ ...report, positions: result?.positions }, null, 2)}
        </pre>
        <Source source={source} />
      </Chrome>
    )
  }
}
