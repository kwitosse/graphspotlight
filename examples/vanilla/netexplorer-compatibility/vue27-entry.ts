import Vue from 'vue'
import { runNetExplorerProbe } from './src/main.js'

new Vue({
  render(createElement) {
    return createElement('main', [
      createElement('h1', 'NetExplorer compatibility probe'),
      createElement('div', {
        ref: 'surface',
        style: { width: '720px', height: '400px' }
      }),
      createElement(
        'pre',
        {
          ref: 'result',
          attrs: { role: 'status' }
        },
        'Running'
      )
    ])
  },
  mounted() {
    const surface = this.$refs.surface as HTMLElement
    const result = this.$refs.result as HTMLElement
    result.textContent = JSON.stringify(
      {
        vue: Vue.version,
        ...runNetExplorerProbe(surface),
        canvasesAfterProbe: surface.querySelectorAll('canvas').length
      },
      null,
      2
    )
  }
}).$mount('#vue-probe')
