import { Chrome, Source } from './Chrome'
import { ServiceMap } from './recipes/react-graph-props'
import source from './recipes/react-graph-props?raw'

export default {
  title: 'Interaction and filtering/Filters',
  id: 'react-graph-props',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const StyleAndFilter = {
  name: 'Style and filter a graph in React',
  render: () => (
    <Chrome>
      <h1>Style and filter a graph in React</h1>
      <p>
        Color services by their state, hide some of them and open one with a
        double click. The connections are curves from side to side.
      </p>
      <ServiceMap />
      <Source source={source} />
    </Chrome>
  )
}
