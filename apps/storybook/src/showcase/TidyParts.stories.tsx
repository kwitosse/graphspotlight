import { Example } from '../Example'
import { TidyParts } from './TidyParts'
import source from './TidyParts?raw'

export default { title: 'Layouts/Tidy parts', id: 'tidy-parts' }

export const AfterManyChanges = {
  name: 'Tidy up after many changes',
  render: () => (
    <Example
      title="Tidy up after many changes"
      lead="Every update leaves the picture as people know it, so long distances build up. Each part of the graph can get a new arrangement at its place while nobody uses it."
      hint="Change some power lines a few times. Then turn the option on and leave the graph alone for a moment."
      source={source}
    >
      <TidyParts />
    </Example>
  )
}
