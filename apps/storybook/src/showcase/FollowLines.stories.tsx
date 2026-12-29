import { Example } from '../Example'
import { FollowLines } from './FollowLines'
import source from './FollowLines?raw'

export default {
  title: 'Interaction and filtering/Follow a line',
  id: 'follow-lines'
}

export const JumpToOtherEnd = {
  name: 'Click a line to jump to its other end',
  render: () => (
    <Example
      title="Click a line to jump to its other end"
      lead="In a large picture, a line often ends somewhere outside the view. One click takes you there."
      hint="Click a line, and click it again to come back. The last button on the left shows the graph in full screen."
      source={source}
      guide="../docs/guides/explore.html"
    >
      <FollowLines />
    </Example>
  )
}
