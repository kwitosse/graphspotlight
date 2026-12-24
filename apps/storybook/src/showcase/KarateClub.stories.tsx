import { Example } from '../Example'
import { KarateClub } from './KarateClub'
import source from './KarateClub?raw'

export default { title: 'Analysis/Communities and ranking', id: 'key-people' }

export const FindKeyPeople = {
  name: 'Find groups and the people who link them',
  render: () => (
    <Example
      title="Find groups and the people who link them"
      lead="A real karate club: colors are the circles of friends that were found, and large dots are the people others meet through."
      hint="Point at the instructor, then the president. The club later split between these two."
      source={source}
      guide="../docs/guides/analytics.html#show-groups-and-key-nodes"
    >
      <KarateClub />
    </Example>
  )
}
