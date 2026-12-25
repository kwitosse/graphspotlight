import { Example } from '../Example'
import { AnimalDendrogram as Graph } from './AnimalDendrogram'
import source from './AnimalDendrogram?raw'

export default { title: 'Layouts/Trees and rings', id: 'dendrogram-layout' }

export const AnimalFamilies = {
  name: 'Line up the ends of a tree',
  render: () => (
    <Example
      title="Line up the ends of a tree"
      lead="Animals by class and family, with all species side by side."
      hint="Switch between the circle and the straight version."
      guide="../docs/guides/layouts.html"
      source={source}
    >
      <Graph />
    </Example>
  )
}
