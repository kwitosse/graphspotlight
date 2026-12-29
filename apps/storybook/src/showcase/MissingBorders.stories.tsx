import { Example } from '../Example'
import { MissingBorders } from './MissingBorders'
import source from './MissingBorders?raw'

export default {
  title: 'Analysis/Communities and ranking',
  id: 'missing-borders'
}

export const FindMissingEdges = {
  name: 'Find connections that are missing',
  render: () => (
    <Example
      title="Find connections that are missing"
      lead="Three borders are missing in this data. Dashed lines suggest where, and some of the guesses are wrong."
      hint="Add the border between France and Germany. Then reject a guess that is wrong."
      source={source}
      guide="../docs/guides/analytics.html#suggest-missing-edges"
    >
      <MissingBorders />
    </Example>
  )
}
