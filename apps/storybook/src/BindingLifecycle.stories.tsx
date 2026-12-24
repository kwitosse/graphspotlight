import { Chrome, Source } from './Chrome'
import { InspectBindingLifecycle } from './recipes/binding-lifecycle'
import source from './recipes/binding-lifecycle?raw'

export default {
  title: 'Frameworks and performance/Binding lifecycle',
  id: 'binding-lifecycle',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const CompareOwnership = {
  name: 'Compare React and Vue lifecycles',
  render: () => (
    <Chrome>
      <h1>Compare React and Vue lifecycles</h1>
      <p>
        Turn on an extension, add a service and see which callback runs in React
        and in Vue.
      </p>
      <InspectBindingLifecycle />
      <Source source={source} />
    </Chrome>
  )
}
