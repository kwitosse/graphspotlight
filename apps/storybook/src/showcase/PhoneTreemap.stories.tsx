import { Example } from '../Example'
import { PhoneTreemap as Graph } from './PhoneTreemap'
import source from './PhoneTreemap?raw'

export default { title: 'Layouts/Groups and networks', id: 'treemap-layout' }

export const PhoneStorage = {
  name: 'See what takes up the most space',
  render: () => (
    <Example
      title="See what takes up the most space"
      lead="The larger the area, the more storage it uses."
      hint="Click Games to see its share."
      guide="../docs/guides/layouts.html"
      source={source}
    >
      <Graph />
    </Example>
  )
}
