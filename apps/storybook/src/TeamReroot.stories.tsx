import { useEffect, useRef, useState } from 'react'
import { Chrome, Source } from './Chrome'
import {
  initialTeamRoot,
  mountTeamReroot,
  teamNames,
  type TeamId,
  type TeamViewReadout
} from './recipes/team-reroot'
import source from './recipes/team-reroot?raw'

export default {
  title: 'Layouts/Trees and rings',
  id: 'team-reroot',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const ChangeTeamPerspective = {
  name: 'Change the root of a tree',
  render: function ChangeTeamPerspective() {
    const surface = useRef<HTMLDivElement>(null)
    const recipe = useRef<ReturnType<typeof mountTeamReroot>>()
    const [view, setView] = useState<TeamViewReadout>()
    useEffect(() => {
      if (!surface.current) return
      const mounted = mountTeamReroot(surface.current, setView)
      recipe.current = mounted
      return () => {
        recipe.current = undefined
        mounted.destroy()
      }
    }, [])

    return (
      <Chrome>
        <h1>Change the root of a tree</h1>
        <p>
          View the same four teams from another starting point. The diamond
          marks the viewing root. Arrows still point from manager to reporting
          team.
        </p>
        <div className="catalog-controls">
          <label>
            View from team{' '}
            <select
              value={view?.root ?? initialTeamRoot}
              onChange={(event) =>
                recipe.current?.setRoot(event.target.value as TeamId)
              }
            >
              {Object.entries(teamNames).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div
          ref={surface}
          role="region"
          aria-label="Team tree canvas"
          className="catalog-preview catalog-canvas"
        />
        <p role="status" aria-label="Team perspective">
          Viewing from {teamNames[view?.root ?? initialTeamRoot]}.{' '}
          {view?.selected
            ? `Selected ${teamNames[view.selected as TeamId]}.`
            : 'No team selected.'}
        </p>
        <table>
          <caption>Team distances from the viewing root</caption>
          <thead>
            <tr>
              <th scope="col">Team</th>
              <th scope="col">Distance in links</th>
            </tr>
          </thead>
          <tbody>
            {view?.teams.map(({ id, depth, point }) => (
              <tr key={id} data-team={id} data-x={point.x} data-y={point.y}>
                <th scope="row">
                  <button
                    type="button"
                    aria-pressed={view.selected === id}
                    onClick={() => recipe.current?.selectTeam(id)}
                  >
                    {teamNames[id]}
                  </button>
                </th>
                <td>{depth === 0 ? '0 (viewing root)' : depth}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h2 id="reporting-links-title">Original reporting links</h2>
        <ul aria-labelledby="reporting-links-title">
          {view?.reportingLinks.map(({ id, source, target, directed }) => (
            <li
              key={id}
              data-edge={id}
              data-source={source}
              data-target={target}
              data-directed={directed}
            >
              {teamNames[source]} manages {teamNames[target]}
            </li>
          ))}
        </ul>
        <Source source={source} />
      </Chrome>
    )
  }
}
