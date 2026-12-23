import { Chrome, Source } from './Chrome'
import { SlimServiceMap } from './recipes/slim-graph'
import source from './recipes/slim-graph?raw'

export default {
  title: 'Getting started/Smaller download',
  id: 'slim-graph',
  // A detailed API check: open by direct link, not listed in the sidebar.
  tags: ['!dev']
}

export const UseSlimGraph = {
  name: 'Ship a smaller graph',
  render: () => (
    <Chrome>
      <h1>Ship a smaller graph</h1>
      <p>
        <code>SlimGraph</code> selects, drags, zooms and arranges like{' '}
        <code>Graph</code>. It leaves out image export, edge animation and
        crossing jumps, so the app downloads less.
      </p>
      <a href="../docs/concepts/bundle-size.html">Compare both components</a>
      <SlimServiceMap />
      <Source source={source} />
    </Chrome>
  )
}
