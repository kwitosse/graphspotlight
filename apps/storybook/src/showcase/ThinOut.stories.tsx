import { Example } from '../Example'
import { ThinOut } from './ThinOut'
import source from './ThinOut?raw'

export default {
  title: 'Analysis/Communities and ranking',
  id: 'thin-out'
}

export const ShowBackbone = {
  name: 'Thin out a dense graph',
  render: () => (
    <Example
      title="Thin out a dense graph"
      lead="100 students write to each other. With only the most important lines, their five classes appear."
      hint="Switch between all lines and fewer."
      source={source}
      guide="../docs/guides/analytics.html#thin-out-a-dense-graph"
    >
      <ThinOut />
    </Example>
  )
}
