import DefaultTheme from 'vitepress/theme-without-fonts'

import { defineAsyncComponent } from 'vue'
import Layout from './Layout.vue'
import './custom.css'
import './comparison.css'

export default {
  extends: DefaultTheme,
  Layout,
  enhanceApp({ app }) {
    app.component(
      'ExampleCatalog',
      defineAsyncComponent(() => import('./components/ExampleCatalog.vue'))
    )
  }
}
