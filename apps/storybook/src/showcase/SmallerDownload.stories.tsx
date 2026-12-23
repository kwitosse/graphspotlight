import { Example } from '../Example'
import { RecipeGraph } from './SmallerDownload'
import source from './SmallerDownload?raw'

export default {
  title: 'Getting started/Smaller download',
  id: 'smaller-download'
}

export const ShipSmallerGraph = {
  name: 'Ship a smaller graph',
  render: () => (
    <Example
      title="Ship a smaller graph"
      lead="SlimGraph looks and feels the same and saves about 20 KB of download."
      hint="Switch to Graph and compare. The picture stays the same, the download grows."
      source={source}
      guide="../docs/concepts/bundle-size.html"
    >
      <RecipeGraph />
    </Example>
  )
}
