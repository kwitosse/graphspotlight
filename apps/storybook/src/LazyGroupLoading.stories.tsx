import { Chrome, Source } from './Chrome'
import { LazyGroupExample } from './recipes/lazy-group-loading'
import source from './recipes/lazy-group-loading?raw'

export default {
  title: 'Layout and groups/Load groups on demand',
  id: 'lazy-group-loading'
}

export const LoadOnDemand = {
  name: 'Load a group without moving its neighbors',
  render: () => (
    <Chrome>
      <h1>Load a group without moving its neighbors</h1>
      <p>
        Choose a response and open Billing. Try retrying a failure with the
        keyboard, or collapse or remove the group while a request is loading.
        Open a loaded group again to reuse its members and their positions.
      </p>
      <LazyGroupExample />
      <Source source={source} />
    </Chrome>
  )
}
