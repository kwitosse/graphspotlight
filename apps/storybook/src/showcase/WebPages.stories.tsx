import { Example } from '../Example'
import { WebPages } from './WebPages'
import source from './WebPages?raw'

export default { title: 'Analysis/Communities and ranking', id: 'web-pages' }

export const StartWithAnOverview = {
  name: 'Open a large graph as an overview',
  render: () => (
    <Example
      title="Open a large graph as an overview"
      lead="A website with 6,000 pages opens as a few groups. The library finds them from the links, and large circles hold many pages."
      hint="Press the number on a group to look inside, and the minus on its box to close it. Or search for a page, such as Music 2700."
      source={source}
      guide="../docs/guides/large-graphs.html#start-with-an-overview"
    >
      <WebPages />
    </Example>
  )
}
