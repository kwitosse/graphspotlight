import DefaultTheme from 'vitepress/theme'

import ExampleCatalog from './components/ExampleCatalog.vue'
import './custom.css'

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component('ExampleCatalog', ExampleCatalog)
  }
}
