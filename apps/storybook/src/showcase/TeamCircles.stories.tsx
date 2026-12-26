import { Example } from '../Example'
import { TeamCircles as Graph } from './TeamCircles'
import source from './TeamCircles?raw'

export default { title: 'Layouts/Groups and networks', id: 'cluster-layout' }

export const TeamsAndMails = {
  name: 'Keep groups in separate circles',
  render: () => (
    <Example
      title="Keep groups in separate circles"
      lead="Each team is a circle. Teams that write to each other are neighbors."
      hint="Hover over a person to see who they write to."
      guide="../docs/guides/layouts.html"
      source={source}
    >
      <Graph />
    </Example>
  )
}
