import { Example } from '../Example'
import { MarkPicture } from './MarkPicture'
import source from './MarkPicture?raw'

export default {
  title: 'Editing, import and export/Watermark',
  id: 'mark-picture'
}

export const AddWatermark = {
  name: 'Mark an exported picture',
  render: () => (
    <Example
      title="Mark an exported picture"
      lead="Write DRAFT across a picture, or its source into a corner, before people share it."
      hint="Choose where the text goes and create an SVG or a PNG."
      source={source}
      guide="../docs/concepts/svg-export.html"
    >
      <MarkPicture />
    </Example>
  )
}
