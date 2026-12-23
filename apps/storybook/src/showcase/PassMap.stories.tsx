import { Example } from '../Example'
import { PassMap } from './PassMap'
import source from './PassMap?raw'

export default { title: 'Layouts/Force', id: 'pass-map' }

export const PullCloser = {
  name: 'Pull strongly linked nodes together',
  render: () => (
    <Example
      title="Pull strongly linked nodes together"
      lead="Let the number of passes decide how close two players stand, and the team's partnerships show up."
      hint="Switch to Same for all and see the partnerships drift apart."
      source={source}
    >
      <PassMap />
    </Example>
  )
}
