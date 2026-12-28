import { Example } from '../Example'
import { HowCompact } from './HowCompact'
import source from './HowCompact?raw'

export default { title: 'Layouts/How compact', id: 'how-compact' }

export const CloserTogether = {
  name: 'Bring nodes closer together',
  render: () => (
    <Example
      title="Bring nodes closer together"
      lead="A compact picture shows larger nodes in the same space. They never overlap, and everything stays about where it was."
      hint="Move the slider from airy to compact and back."
      source={source}
    >
      <HowCompact />
    </Example>
  )
}
