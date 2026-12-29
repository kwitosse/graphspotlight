import { Example } from '../Example'
import { ShopSchema } from './ShopSchema'
import source from './ShopSchema?raw'

export default {
  title: 'Layouts/Groups and networks',
  id: 'orthogonal-layout'
}

export const ShopTables = {
  name: 'Draw a schema with right angles',
  render: () => (
    <Example
      title="Draw a schema with right angles"
      lead="Linked tables stand close together, and lines go around the others."
      hint="Switch to layers, or put a box around each area."
      source={source}
      guide="../docs/guides/layouts.html#right-angles-without-a-direction"
    >
      <ShopSchema />
    </Example>
  )
}
