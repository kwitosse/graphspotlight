import { Example } from '../Example'
import { LinkedViews } from './LinkedViews'
import source from './LinkedViews?raw'

export default {
  title: 'Interaction and filtering/Minimap and overview',
  id: 'linked-views'
}

export const LinkTwoViews = {
  name: 'Link two views of the same graph',
  render: () => (
    <Example
      title="Link two views of the same graph"
      lead="Select someone in one view and find the same person in the other."
      hint="Click Tom in the left view and see who he works with on the right."
      source={source}
    >
      <LinkedViews />
    </Example>
  )
}
