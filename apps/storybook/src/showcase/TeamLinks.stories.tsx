import { Example } from '../Example'
import { TeamLinks } from './TeamLinks'
import source from './TeamLinks?raw'

export default { title: 'Analysis/Communities and ranking', id: 'team-links' }

export const FindTeamLinks = {
  name: 'Find the links that hold groups together',
  render: () => (
    <Example
      title="Find the links that hold groups together"
      lead="The more shortest routes use a link, the wider it is. Links between offices stand out."
      hint="Cut the widest link until the offices fall apart."
      source={source}
      guide="../docs/guides/analytics.html#find-the-edges-that-link-groups"
    >
      <TeamLinks />
    </Example>
  )
}
