import { Example } from '../Example'
import { FilmCrew } from './FilmCrew'
import source from './FilmCrew?raw'

export default { title: 'Groups/Nested groups', id: 'film-crew' }

export const ColorAndSumUp = {
  name: 'Color groups and sum up closed ones',
  render: () => (
    <Example
      title="Color groups and sum up closed ones"
      lead="Every department has its own color. A closed one shows how many people it has and what they cost."
      hint="Close Camera with the button at its corner and read the second line."
      source={source}
      guide="../docs/concepts/nested-groups.html"
    >
      <FilmCrew />
    </Example>
  )
}
