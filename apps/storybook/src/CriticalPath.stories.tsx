import { useState } from 'react'
import { Chrome, Source } from './Chrome'
import { inspectProjectSchedule } from './recipes/critical-path'
import source from './recipes/critical-path?raw'

export default {
  title: 'Analysis/Scheduling and decisions',
  id: 'critical-path',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const RescheduleActivities = {
  name: 'Find the critical path',
  render: function RescheduleActivities() {
    const [shortenReview, setShortenReview] = useState(false)
    const schedule = inspectProjectSchedule(shortenReview ? 4 : 6)
    return (
      <Chrome>
        <h1>Find the critical path</h1>
        <p>
          Shorten an activity and see whether the critical path changes.
          Implementation and security review start after intake. Publishing
          waits for both. Archive notes can start independently.
        </p>
        <div className="catalog-controls">
          <label>
            <input
              type="checkbox"
              checked={shortenReview}
              onChange={(event) =>
                setShortenReview(event.currentTarget.checked)
              }
            />{' '}
            Shorten security review to four hours
          </label>
        </div>
        <p>
          Project duration{' '}
          <output aria-label="Project duration">
            {schedule.totalDuration} hours
          </output>
        </p>
        <div style={{ overflowX: 'auto' }}>
          <table
            style={{
              width: '100%',
              textAlign: 'left',
              fontVariantNumeric: 'tabular-nums'
            }}
          >
            <caption>Activity schedule in hours</caption>
            <thead>
              <tr>
                <th scope="col">Activity</th>
                <th scope="col">Duration</th>
                <th scope="col">Earliest start</th>
                <th scope="col">Earliest finish</th>
                <th scope="col">Latest start</th>
                <th scope="col">Latest finish</th>
                <th scope="col">Slack</th>
                <th scope="col">Critical</th>
              </tr>
            </thead>
            <tbody>
              {schedule.activities.map((row) => (
                <tr key={row.activity}>
                  <th scope="row">{row.activity}</th>
                  <td>{row.duration}</td>
                  <td>{row.earliestStart}</td>
                  <td>{row.earliestFinish}</td>
                  <td>{row.latestStart}</td>
                  <td>{row.latestFinish}</td>
                  <td>{row.slack}</td>
                  <td>{row.critical ? 'Yes' : 'No'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <h2 id="critical-dependencies">Critical dependencies</h2>
        <ul aria-labelledby="critical-dependencies">
          {schedule.dependencies.map(({ id, source, target }) => (
            <li key={id}>
              {source} → {target}
            </li>
          ))}
        </ul>
        <Source source={source} />
      </Chrome>
    )
  }
}
