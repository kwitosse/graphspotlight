import { Chrome, Source } from './Chrome'
import { LazyGroupExample } from './recipes/lazy-group-loading'
import source from './recipes/lazy-group-loading?raw'

export default {
  title: 'Groups/Expand and collapse',
  id: 'lazy-group-loading',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const LoadOnDemand = {
  name: 'Load group members on demand',
  render: () => (
    <Chrome>
      <h1>Load group members on demand</h1>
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
