import { mountSavedQueryDemo } from '../../../shared/saved-query-demo.js'
import '../../../shared/saved-query-demo.css'
const dispose = mountSavedQueryDemo(
  document.querySelector<HTMLElement>('#app')!
)
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) dispose()
})
