import { Example } from '../Example'
import { PowerCut } from './PowerCut'
import source from './PowerCut?raw'

export default { title: 'Nodes and edges/Annotations', id: 'power-cut' }

export const MarkUpAndSave = {
  name: 'Add arrows, boxes and notes',
  render: () => (
    <Example
      title="Add arrows, boxes and notes"
      lead="Point at what matters and save it together with the view."
      hint="Save the view, remove the notes, move the graph and open the saved view."
      source={source}
      guide="../docs/concepts/annotations.html"
    >
      <PowerCut />
    </Example>
  )
}
