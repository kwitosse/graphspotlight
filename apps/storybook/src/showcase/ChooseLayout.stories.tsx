import { Example } from '../Example'
import { ChooseLayout as LayoutPicker } from './ChooseLayout'
import source from './ChooseLayout?raw'

export default { title: 'Layouts/Choose a layout', id: 'choose-layout' }

export const CompareLayouts = {
  name: 'Choose a layout',
  render: () => (
    <Example
      title="Choose a layout"
      lead="One set of data, four arrangements. Each one answers a different question."
      hint="Choose Rings and watch every language move to its new place."
      guide="../docs/guides/layouts.html"
      source={source}
    >
      <LayoutPicker />
    </Example>
  )
}
