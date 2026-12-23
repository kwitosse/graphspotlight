import { Example } from '../Example'
import { LineStyles } from './LineStyles'
import source from './LineStyles?raw'

export default { title: 'Nodes and edges/Shapes and styles', id: 'edge-styles' }

export const ReadRelations = {
  name: 'Tell relations apart by line style',
  render: () => (
    <Example
      title="Tell relations apart by line style"
      lead="Color, dashes, width and markers make love and feud look different at once."
      hint="Choose Feud to see who kills whom."
      source={source}
    >
      <LineStyles />
    </Example>
  )
}
