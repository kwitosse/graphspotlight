import { addons } from 'storybook/manager-api'
import { create } from 'storybook/theming/create'
import {
  type Appearance,
  appearanceKey,
  parseAppearance
} from '../../../examples/shared/product-appearance'

const media = matchMedia('(prefers-color-scheme: dark)')

function productTheme() {
  let preference: Appearance = 'system'
  try {
    preference = parseAppearance(
      localStorage.getItem(appearanceKey) ??
        localStorage.getItem('graphspotlight:storybook:appearance')
    )
  } catch {
    // Follow the system when storage is unavailable.
  }
  const base =
    preference === 'system' ? (media.matches ? 'dark' : 'light') : preference
  document.documentElement.dataset.graphoraTheme = base
  const styles = getComputedStyle(document.documentElement)
  const token = (name: string) =>
    styles.getPropertyValue('--product-' + name).trim()
  return create({
    base,
    brandTitle: 'GraphSpotlight',
    brandUrl: './?path=/story/start--find-a-feature',
    brandTarget: '_self',
    brandImage: './brand/lockup-' + base + '.svg',
    fontBase: token('font'),
    fontCode: token('mono'),
    colorPrimary: token('accent'),
    colorSecondary: token('accent'),
    appBg: token('subtle'),
    appContentBg: token('surface'),
    appPreviewBg: token('page'),
    appHoverBg: token('active'),
    appBorderColor: token('line'),
    appBorderRadius: parseInt(token('radius')),
    textColor: token('text'),
    textMutedColor: token('muted'),
    textInverseColor: token('on-accent'),
    barBg: token('surface'),
    barTextColor: token('muted'),
    barHoverColor: token('hover'),
    barSelectedColor: token('accent'),
    inputBg: token('surface'),
    inputTextColor: token('text'),
    inputBorder: token('control'),
    inputBorderRadius: parseInt(token('radius'))
  })
}

addons.setConfig({
  theme: productTheme(),
  layout: { showPanel: false },
  layoutCustomisations: { showPanel: () => false },
  sidebar: { collapsedRoots: ['api-reference'] }
})

addons.register('graphspotlight/appearance', (api) => {
  const refresh = () => api.setOptions({ theme: productTheme() })
  media.addEventListener('change', refresh)
  window.addEventListener('storage', (event) => {
    if (event.key === appearanceKey || event.key === null) refresh()
  })
})
