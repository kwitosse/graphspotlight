import { Chrome, Source } from './Chrome'
import { DependencySchedule } from '../.generated/dependency-schedule'
import schedule from '../.generated/dependency-schedule.tsx?raw'
import lanes from '../.generated/team-lanes.ts?raw'
import windowSource from '../.generated/temporal-window.ts?raw'

export default {
  title: 'Analysis/Scheduling and decisions',
  id: 'dependency-schedule',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const EditReviewInput = {
  name: 'Edit a proofing schedule',
  render: () => (
    <Chrome>
      <DependencySchedule />
      <h2>Copy the profile</h2>
      <p>
        Save the three files together in a React TypeScript app and render{' '}
        <code>{'<DependencySchedule />'}</code>.{' '}
        <a href="../docs/guides/dependency-schedule.html" target="_top">
          Setup and calendar rules
        </a>
      </p>
      <Source label="dependency-schedule.tsx" source={schedule} />
      <Source label="team-lanes.ts" source={lanes} />
      <Source label="temporal-window.ts" source={windowSource} />
    </Chrome>
  )
}
