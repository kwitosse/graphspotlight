import { Chrome, Source } from './Chrome'
import { InspectBindingLifecycle } from './recipes/binding-lifecycle'
import source from './recipes/binding-lifecycle?raw'

export default {
  title: 'Import, export and integrate/Binding ownership',
  id: 'binding-lifecycle'
}

export const CompareOwnership = {
  name: 'Inspect React and Vue binding ownership',
  render: () => (
    <Chrome>
      <h1>Inspect React and Vue binding ownership</h1>
      <p>
        Enable each binding’s extension, add a service and see which lifecycle
        callback runs. Inspect the live React edge overlay and the resolved Vue
        input policy.
      </p>
      <InspectBindingLifecycle />
      <Source source={source} />
    </Chrome>
  )
}
