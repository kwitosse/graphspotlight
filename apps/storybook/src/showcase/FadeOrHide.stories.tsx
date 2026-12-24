import { Example } from '../Example'
import { FadeOrHide } from './FadeOrHide'
import source from './FadeOrHide?raw'

export default {
  title: 'Interaction and filtering/Filters',
  id: 'fade-or-hide'
}

export const FadeOrHideOthers = {
  name: 'Fade or hide what does not match',
  render: () => (
    <Example
      title="Fade or hide what does not match"
      lead="Keep the rest as faint context, or remove it to focus on the matches."
      hint="Change Fade to Hide, then choose Vegetarian."
      source={source}
    >
      <FadeOrHide />
    </Example>
  )
}
