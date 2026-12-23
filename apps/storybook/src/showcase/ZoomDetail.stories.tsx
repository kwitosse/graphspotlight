import { Example } from '../Example'
import { ZoomDetail } from './ZoomDetail'
import source from './ZoomDetail?raw'

export default { title: 'Nodes and edges/Labels', id: 'detail-by-zoom' }

export const ZoomIntoMap = {
  name: 'Show more detail when zooming in',
  render: () => (
    <Example
      title="Show more detail when zooming in"
      lead="The overview stays calm. Come closer and each place tells you more."
      hint="Drag the zoom slider to the right."
      source={source}
    >
      <ZoomDetail />
    </Example>
  )
}
