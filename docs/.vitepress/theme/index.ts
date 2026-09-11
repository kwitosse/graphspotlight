import DefaultTheme from 'vitepress/theme'

import ExampleCatalog from './components/ExampleCatalog.vue'
import Layout from './Layout.vue'
import './custom.css'

export default {
  extends: DefaultTheme,
  Layout,
  enhanceApp({ app }) {
    app.component('ExampleCatalog', ExampleCatalog)
  }
}
