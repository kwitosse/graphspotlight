import { Example } from '../Example'
import { SimilarProducts } from './SimilarProducts'
import source from './SimilarProducts?raw'

export default {
  title: 'Analysis/Communities and ranking',
  id: 'similar-products'
}

export const FindSimilarProducts = {
  name: 'Find products with the same buyers',
  render: () => (
    <Example
      title="Find products with the same buyers"
      lead="The stronger the blue, the more buyers a product shares with the one you picked."
      hint="Click the yoga mat. Then click a person to find people with the same taste."
      source={source}
      guide="../docs/guides/analytics.html#find-nodes-with-similar-neighbors"
    >
      <SimilarProducts />
    </Example>
  )
}
