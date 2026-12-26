import { Example } from '../Example'
import { ForumAtlas as Graph } from './ForumAtlas'
import source from './ForumAtlas?raw'

export default {
  title: 'Layouts/Groups and networks',
  id: 'force-atlas-layout'
}

export const ForumTopics = {
  name: 'Find topics in a large network',
  render: () => (
    <Example
      title="Find topics in a large network"
      lead="600 members of a forum. Whoever answers each other moves together."
      hint="Choose Tight to pull the topics further apart."
      guide="../docs/guides/layouts.html"
      source={source}
    >
      <Graph />
    </Example>
  )
}
